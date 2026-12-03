/**
 * Shared GradeLine types.
 *
 * These mirror the database tables in supabase/migrations. When the schema
 * changes, update these too (or regenerate with `pnpm db:types` and switch to
 * the generated types).
 */

/** What a person can do inside one company. One person can have different roles at PEI and Boom. */
export type CompanyRole = "admin" | "office" | "foreman" | "field";

export type PayType = "hourly" | "salary";

/**
 * Life of a time entry:
 * open (clocked in) → submitted (clocked out) → approved (by office/admin) → exported (sent to payroll).
 * A rejected entry goes back to the employee to fix.
 */
export type TimeEntryStatus = "open" | "submitted" | "approved" | "rejected" | "exported";

export type JobStatus = "bidding" | "scheduled" | "active" | "on_hold" | "complete" | "closed";

/** How weekly overtime is counted for someone who works for more than one company. */
export type OvertimeMode = "per_employer" | "combined";

/** 0 = Sunday … 6 = Saturday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Organization {
  id: string;
  name: string;
}

export interface Company {
  id: string;
  organization_id: string;
  name: string;
  short_name: string;
  /** Hex color used to badge this company's jobs everywhere in the app. */
  color: string;
  /** IANA time zone, e.g. America/Chicago (east SD) or America/Denver (west SD). */
  time_zone: string;
  workweek_starts_on: Weekday;
}

export interface Profile {
  id: string;
  organization_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  is_org_admin: boolean;
}

export interface Employment {
  id: string;
  company_id: string;
  user_id: string;
  role: CompanyRole;
  pay_type: PayType;
  labor_class: string | null;
  qb_employee_name: string | null;
  active: boolean;
}

export interface Job {
  id: string;
  company_id: string;
  customer_id: string | null;
  number: string | null;
  name: string;
  status: JobStatus;
  job_type: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  qb_customer_job: string | null;
}

export interface CostCode {
  id: string;
  company_id: string;
  code: string;
  name: string;
  qb_service_item: string | null;
  active: boolean;
}

export interface TimeEntry {
  id: string;
  company_id: string;
  employment_id: string;
  job_id: string;
  cost_code_id: string | null;
  equipment_id: string | null;
  clock_in: string;
  clock_out: string | null;
  break_minutes: number;
  status: TimeEntryStatus;
  notes: string | null;
}
