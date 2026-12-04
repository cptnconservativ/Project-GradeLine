import "server-only";

import {
  addDays,
  buildPayrollCsv,
  buildQbdTimeIif,
  localDate,
  planPayrollExport,
  workweekStart,
  type PayrollPlan,
} from "@gradeline/core";
import type { createClient } from "@/lib/supabase/server";
import { loadTimesheet, type Timesheet } from "@/lib/timesheets";

/**
 * Payroll export: one company's approved time for one workweek, ready for
 * QuickBooks Desktop. Uses the same timesheet loader (and overtime) as the
 * approval screen, so the numbers always match.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface PayrollExportRow {
  id: string;
  week_start: string;
  entry_count: number;
  regular_minutes: number;
  overtime_minutes: number;
  created_at: string;
  undone_at: string | null;
  creator: { full_name: string } | null;
  undoer: { full_name: string } | null;
}

export interface PayrollView {
  sheet: Timesheet;
  plan: PayrollPlan;
  exports: PayrollExportRow[];
  /** QuickBooks names to suggest when fixing a missing one. */
  suggestions: { employee: string[]; job: string[]; service_item: string[] };
}

/** Payroll is normally run for last week. */
export function defaultPayrollWeek(timeZone: string, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6): string {
  return addDays(workweekStart(localDate(new Date(), timeZone), weekStartsOn), -7);
}

export async function loadPayroll(
  supabase: Supabase,
  request: { companyId?: string; week?: string | null },
): Promise<PayrollView | { error: string }> {
  let sheet = await loadTimesheet(supabase, request);
  if ("error" in sheet) return sheet;
  if (!request.week) {
    sheet = await loadTimesheet(supabase, {
      companyId: sheet.company.id,
      week: defaultPayrollWeek(sheet.company.time_zone, sheet.company.workweek_starts_on),
    });
    if ("error" in sheet) return sheet;
  }
  if (!sheet.canApprove) return { error: "Payroll export is for office staff and admins." };

  const { company } = sheet;
  const plan = planFromSheet(sheet);

  const [exportsResult, roster, jobs, items] = await Promise.all([
    supabase
      .from("payroll_exports")
      .select(
        "id, week_start, entry_count, regular_minutes, overtime_minutes, created_at, undone_at, creator:profiles!payroll_exports_created_by_fkey(full_name), undoer:profiles!payroll_exports_undone_by_fkey(full_name)",
      )
      .eq("company_id", company.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("qb_employees").select("qb_name").eq("company_id", company.id).eq("active", true).order("qb_name"),
    supabase.from("jobs").select("qb_customer_job").eq("company_id", company.id).not("qb_customer_job", "is", null).order("qb_customer_job"),
    supabase.from("qb_service_items").select("name").eq("company_id", company.id).eq("active", true).order("name"),
  ]);

  return {
    sheet,
    plan,
    exports: (exportsResult.data ?? []) as unknown as PayrollExportRow[],
    suggestions: {
      employee: (roster.data ?? []).map((r) => r.qb_name as string),
      job: [...new Set((jobs.data ?? []).map((r) => r.qb_customer_job as string))],
      service_item: (items.data ?? []).map((r) => r.name as string),
    },
  };
}

export function planFromSheet(sheet: Timesheet): PayrollPlan {
  const entries = sheet.employees.flatMap((e) => e.entries);
  return planPayrollExport(
    entries.map((e) => ({
      id: e.id,
      userId: e.userId,
      employeeName: e.employeeName,
      employmentId: e.employmentId,
      qbEmployeeName: e.qbEmployeeName,
      clockIn: e.clockIn,
      clockOut: e.clockOut,
      status: e.status,
      workedMinutes: e.workedMinutes,
      overtimeMinutes: e.overtimeMinutes,
      exportedRegularMinutes: e.exportedRegularMinutes,
      exportedOvertimeMinutes: e.exportedOvertimeMinutes,
      job: e.job
        ? { id: e.job.id, label: `${e.job.number ?? ""} ${e.job.name}`.trim(), qbCustomerJob: e.job.qbCustomerJob, isOverhead: e.job.isOverhead }
        : null,
      costCode: e.costCode
        ? { id: e.costCode.id, label: `${e.costCode.code} ${e.costCode.name}`, qbServiceItem: e.costCode.qbServiceItem }
        : null,
      note: e.notes,
    })),
    {
      timeZone: sheet.company.time_zone,
      regularPayrollItem: sheet.company.qb_regular_payroll_item,
      overtimePayrollItem: sheet.company.qb_overtime_payroll_item,
    },
  );
}

export function payrollFiles(sheet: Timesheet, plan: PayrollPlan) {
  return {
    iif: buildQbdTimeIif(plan.lines, { companyName: sheet.company.qb_company_name ?? sheet.company.name }),
    csv: buildPayrollCsv(plan.lines),
  };
}
