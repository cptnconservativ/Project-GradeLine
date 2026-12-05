import {
  addDays,
  calculateWeeklyOvertime,
  localDate,
  timesheetFlags,
  workedMinutes,
  workweekStart,
  zonedTimeToUtc,
  type FlagResult,
  type OvertimeMode,
  type OvertimeResult,
  type TimeEntryStatus,
  type Weekday,
} from "@gradeline/core";
import type { createClient } from "@/lib/supabase/server";

/**
 * Loads one company's time for one workweek, with overtime and review flags.
 * Used by the timesheet approval page and the payroll export. Row-level
 * security decides what the signed-in person can see.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface TimesheetCompany {
  id: string;
  name: string;
  short_name: string;
  color: string;
  time_zone: string;
  workweek_starts_on: Weekday;
  qb_company_name: string | null;
  qb_regular_payroll_item: string;
  qb_overtime_payroll_item: string;
}

export interface TimesheetEntry {
  id: string;
  companyId: string;
  userId: string;
  employmentId: string;
  employeeName: string;
  qbEmployeeName: string | null;
  clockIn: string;
  clockOut: string | null;
  breakMinutes: number;
  status: TimeEntryStatus;
  notes: string | null;
  reviewNote: string | null;
  /** Set when a foreman or the office punched for this person. */
  punchedBy: string | null;
  job: { id: string; number: string | null; name: string; qbCustomerJob: string | null; isOverhead: boolean } | null;
  costCode: { id: string; code: string; name: string; qbServiceItem: string | null } | null;
  /** Regular / overtime split already sent to payroll (exported shifts). */
  exportedRegularMinutes: number | null;
  exportedOvertimeMinutes: number | null;
  equipment: string | null;
  equipmentId: string | null;
  enteredByOffice: boolean;
  /** Local work date (YYYY-MM-DD) in the company's time zone. */
  workDate: string;
  workedMinutes: number;
  overtimeMinutes: number;
  flags: FlagResult[];
}

export interface EmployeeWeek {
  userId: string;
  name: string;
  entries: TimesheetEntry[];
  regularMinutes: number;
  overtimeMinutes: number;
  /** Hours this person worked at the group's other company this week (combined overtime only). */
  otherCompanyMinutes: number;
}

export interface Timesheet {
  companies: TimesheetCompany[];
  company: TimesheetCompany;
  weekStart: string;
  overtimeMode: OvertimeMode;
  canApprove: boolean;
  employees: EmployeeWeek[];
}

const ENTRY_FIELDS = `
  id, company_id, employment_id, job_id, clock_in, clock_out, break_minutes, status, notes, review_note, cost_code_id, equipment_id,
  entered_by_office,
  exported_regular_minutes, exported_overtime_minutes, clock_in_offline, clock_out_offline,
  clock_in_latitude, clock_in_longitude, clock_in_accuracy_m,
  clock_out_latitude, clock_out_longitude, clock_out_accuracy_m,
  jobs(number, name, job_type, latitude, longitude, geofence_radius_m, qb_customer_job),
  cost_codes(code, name, qb_service_item),
  equipment(unit_number),
  employments(user_id, qb_employee_name, profiles(full_name)),
  created_by, clock_out_by,
  creator:profiles!time_entries_created_by_fkey(full_name),
  closer:profiles!time_entries_clock_out_by_fkey(full_name)
`;

interface EntryRow {
  id: string;
  company_id: string;
  employment_id: string;
  job_id: string;
  exported_regular_minutes: number | null;
  exported_overtime_minutes: number | null;
  clock_in_offline: boolean;
  clock_out_offline: boolean;
  clock_in: string;
  clock_out: string | null;
  break_minutes: number;
  status: TimeEntryStatus;
  notes: string | null;
  review_note: string | null;
  cost_code_id: string | null;
  equipment_id: string | null;
  entered_by_office: boolean;
  clock_in_latitude: number | null;
  clock_in_longitude: number | null;
  clock_in_accuracy_m: number | null;
  clock_out_latitude: number | null;
  clock_out_longitude: number | null;
  clock_out_accuracy_m: number | null;
  jobs: {
    number: string | null;
    name: string;
    job_type: string | null;
    latitude: number | null;
    longitude: number | null;
    geofence_radius_m: number;
    qb_customer_job: string | null;
  } | null;
  cost_codes: { code: string; name: string; qb_service_item: string | null } | null;
  equipment: { unit_number: string } | null;
  employments: {
    user_id: string;
    qb_employee_name: string | null;
    profiles: { full_name: string } | null;
  } | null;
  created_by: string | null;
  clock_out_by: string | null;
  creator: { full_name: string } | null;
  closer: { full_name: string } | null;
}

/** "Clocked in by Luis Foreman" when someone else punched for this person (crew clock-in, office). */
function punchedBy(r: EntryRow, userId: string): string | null {
  if (r.entered_by_office) return `Added by ${r.creator?.full_name ?? "the office"}`;
  const inBy = r.created_by && r.created_by !== userId ? (r.creator?.full_name ?? "someone else") : null;
  const outBy = r.clock_out_by && r.clock_out_by !== userId ? (r.closer?.full_name ?? "someone else") : null;
  if (inBy && outBy && inBy === outBy) return `Clocked in and out by ${inBy}`;
  if (inBy && outBy) return `Clocked in by ${inBy}, out by ${outBy}`;
  if (inBy) return `Clocked in by ${inBy}`;
  if (outBy) return `Clocked out by ${outBy}`;
  return null;
}

const toNumber = (v: number | string | null) => (v === null ? null : Number(v));

function location(lat: number | null, lng: number | null, accuracy: number | null) {
  if (lat === null || lng === null) return null;
  return { latitude: Number(lat), longitude: Number(lng), accuracyMeters: toNumber(accuracy) };
}

/** A safe "YYYY-MM-DD", or null. */
export function parseWeek(value: string | string[] | undefined): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

export async function loadTimesheet(
  supabase: Supabase,
  request: { companyId?: string; week?: string | null },
): Promise<Timesheet | { error: string }> {
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return { error: "You are signed out." };

  const [companiesResult, profileResult, rolesResult, orgResult] = await Promise.all([
    supabase
      .from("companies")
      .select(
        "id, name, short_name, color, time_zone, workweek_starts_on, qb_company_name, qb_regular_payroll_item, qb_overtime_payroll_item",
      )
      .order("name"),
    supabase.from("profiles").select("is_org_admin").eq("id", userId).maybeSingle(),
    supabase.from("employments").select("company_id, role").eq("user_id", userId).eq("active", true),
    supabase.from("organizations").select("overtime_mode").maybeSingle(),
  ]);
  if (companiesResult.error) return { error: companiesResult.error.message };

  const isOrgAdmin = profileResult.data?.is_org_admin ?? false;
  const roles = new Map((rolesResult.data ?? []).map((r) => [r.company_id as string, r.role as string]));
  const supervises = (id: string) => isOrgAdmin || ["admin", "office", "foreman"].includes(roles.get(id) ?? "");

  const companies = ((companiesResult.data ?? []) as TimesheetCompany[]).filter((c) => supervises(c.id));
  if (companies.length === 0) {
    return { error: "Timesheets are for office staff, admins and foremen." };
  }
  const company = companies.find((c) => c.id === request.companyId) ?? companies[0]!;
  const canApprove = isOrgAdmin || ["admin", "office"].includes(roles.get(company.id) ?? "");
  const overtimeMode = (orgResult.data?.overtime_mode ?? "per_employer") as OvertimeMode;

  const tz = company.time_zone;
  const weekStart = workweekStart(
    request.week ?? localDate(new Date(), tz),
    company.workweek_starts_on,
  );
  const from = zonedTimeToUtc(`${weekStart}T00:00`, tz);
  const to = zonedTimeToUtc(`${addDays(weekStart, 7)}T00:00`, tz);

  // All visible companies are loaded so combined overtime can count hours at
  // both. Only this company's entries are shown.
  const { data, error } = await supabase
    .from("time_entries")
    .select(ENTRY_FIELDS)
    .gte("clock_in", from)
    .lt("clock_in", to)
    .order("clock_in");
  if (error) return { error: error.message };
  const rows = (data ?? []) as unknown as EntryRow[];

  const overtime = new Map<string, OvertimeResult>(
    calculateWeeklyOvertime(
      rows.map((r) => ({
        id: r.id,
        userId: r.employments?.user_id ?? "",
        companyId: r.company_id,
        clockIn: r.clock_in,
        clockOut: r.clock_out,
        breakMinutes: r.break_minutes,
      })),
      { mode: overtimeMode, timeZone: tz, weekStartsOn: company.workweek_starts_on },
    ).map((r) => [r.entryId, r]),
  );

  const byUser = new Map<string, EmployeeWeek>();
  for (const r of rows) {
    const uid = r.employments?.user_id ?? "unknown";
    const name = r.employments?.profiles?.full_name ?? "Unknown";
    const week = byUser.get(uid) ?? {
      userId: uid,
      name,
      entries: [],
      regularMinutes: 0,
      overtimeMinutes: 0,
      otherCompanyMinutes: 0,
    };
    byUser.set(uid, week);
    const ot = overtime.get(r.id);

    if (r.company_id !== company.id) {
      week.otherCompanyMinutes += ot?.workedMinutes ?? 0;
      continue;
    }

    week.regularMinutes += ot?.regularMinutes ?? 0;
    week.overtimeMinutes += ot?.overtimeMinutes ?? 0;
    const job = r.jobs;
    week.entries.push({
      id: r.id,
      companyId: r.company_id,
      userId: uid,
      employmentId: r.employment_id,
      employeeName: name,
      qbEmployeeName: r.employments?.qb_employee_name ?? null,
      clockIn: r.clock_in,
      clockOut: r.clock_out,
      breakMinutes: r.break_minutes,
      status: r.status,
      notes: r.notes,
      reviewNote: r.review_note,
      punchedBy: punchedBy(r, uid),
      job: job
        ? { id: r.job_id, number: job.number, name: job.name, qbCustomerJob: job.qb_customer_job, isOverhead: job.job_type === "overhead" }
        : null,
      costCode:
        r.cost_codes && r.cost_code_id
          ? { id: r.cost_code_id, code: r.cost_codes.code, name: r.cost_codes.name, qbServiceItem: r.cost_codes.qb_service_item }
          : null,
      exportedRegularMinutes: r.exported_regular_minutes,
      exportedOvertimeMinutes: r.exported_overtime_minutes,
      equipment: r.equipment?.unit_number ?? null,
      equipmentId: r.equipment_id,
      enteredByOffice: r.entered_by_office,
      workDate: localDate(r.clock_in, tz),
      workedMinutes: r.clock_out ? workedMinutes(r.clock_in, r.clock_out, r.break_minutes) : 0,
      overtimeMinutes: ot?.overtimeMinutes ?? 0,
      flags: timesheetFlags({
        clockIn: r.clock_in,
        clockOut: r.clock_out,
        breakMinutes: r.break_minutes,
        costCodeId: r.cost_code_id,
        clockInLocation: location(r.clock_in_latitude, r.clock_in_longitude, r.clock_in_accuracy_m),
        clockOutLocation: location(r.clock_out_latitude, r.clock_out_longitude, r.clock_out_accuracy_m),
        site:
          job && job.latitude !== null && job.longitude !== null
            ? { latitude: Number(job.latitude), longitude: Number(job.longitude), radiusMeters: job.geofence_radius_m }
            : null,
        isOverheadJob: job?.job_type === "overhead",
        clockInOffline: r.clock_in_offline,
        clockOutOffline: r.clock_out_offline,
        enteredByOffice: r.entered_by_office,
      }),
    });
  }

  const employees = [...byUser.values()]
    .filter((e) => e.entries.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  return { companies, company, weekStart, overtimeMode, canApprove, employees };
}

/** Choices for adding a shift or changing its job, task or machine (one company). */
export interface ShiftOptions {
  people: { employmentId: string; name: string }[];
  jobs: { id: string; label: string }[];
  costCodes: { id: string; label: string }[];
  equipment: { id: string; label: string }[];
}

export async function loadShiftOptions(supabase: Supabase, companyId: string): Promise<ShiftOptions> {
  const [people, jobs, costCodes, equipment] = await Promise.all([
    supabase
      .from("employments")
      .select("id, profiles(full_name)")
      .eq("company_id", companyId)
      .eq("active", true),
    supabase
      .from("jobs")
      .select("id, number, name, status")
      .eq("company_id", companyId)
      .neq("status", "bidding")
      .order("number", { nullsFirst: false }),
    supabase.from("cost_codes").select("id, code, name").eq("company_id", companyId).eq("active", true).order("code"),
    supabase.from("equipment").select("id, unit_number, name").eq("company_id", companyId).eq("active", true).order("unit_number"),
  ]);
  return {
    people: ((people.data ?? []) as unknown as { id: string; profiles: { full_name: string } | null }[])
      .map((p) => ({ employmentId: p.id, name: p.profiles?.full_name ?? "Unknown" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    jobs: (jobs.data ?? []).map((j) => ({
      id: j.id as string,
      label: `${j.number ? `${j.number} ` : ""}${j.name}${j.status === "closed" || j.status === "complete" ? " (finished)" : ""}`,
    })),
    costCodes: (costCodes.data ?? []).map((c) => ({ id: c.id as string, label: `${c.code} ${c.name}` })),
    equipment: (equipment.data ?? []).map((e) => ({ id: e.id as string, label: `${e.unit_number} ${e.name}` })),
  };
}
