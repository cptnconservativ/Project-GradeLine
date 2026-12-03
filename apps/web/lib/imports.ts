import "server-only";

import {
  autoMapColumns,
  BT_SCHEDULE_FIELDS,
  BT_TIME_FIELDS,
  findHeaderRow,
  matchName,
  missingRequired,
  normalizeName,
  parseCsv,
  readBuildertrendSchedule,
  readBuildertrendTime,
  type BtScheduleField,
  type BtTimeField,
  type Cell,
  type ColumnMapping,
  type FieldSpec,
  type MatchCandidate,
  type RowProblem,
} from "@gradeline/core";
import { readSheet } from "read-excel-file/node";
import type { createClient } from "@/lib/supabase/server";

/**
 * Server-side Buildertrend import: file → rows → matched records → database.
 * Runs as the signed-in person, so row-level security limits it to office
 * staff and admins of the chosen company.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ImportKind = "bt_time" | "bt_schedule";

export const IMPORT_KINDS: Record<ImportKind, { label: string; fields: FieldSpec[] }> = {
  bt_time: { label: "Buildertrend time clock", fields: BT_TIME_FIELDS },
  bt_schedule: { label: "Buildertrend schedule", fields: BT_SCHEDULE_FIELDS },
};

export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

/** Reads an uploaded .xlsx or .csv into rows of cells (first sheet only). */
export async function fileToRows(file: File): Promise<Cell[][]> {
  const name = file.name.toLowerCase();
  const bytes = Buffer.from(await file.arrayBuffer());
  if (name.endsWith(".csv") || file.type === "text/csv") {
    return parseCsv(bytes.toString("utf8"));
  }
  if (name.endsWith(".xlsx")) {
    return (await readSheet(bytes)) as Cell[][];
  }
  throw new Error("Upload the export as an Excel (.xlsx) or CSV file. Older .xls files: open in Excel and Save As .xlsx.");
}

export interface ColumnPlan {
  headerRowIndex: number;
  headers: string[];
  mapping: ColumnMapping;
  missing: FieldSpec[];
}

/** Finds the header row and which column feeds each field. `overrides` come from the person's own choices. */
export function planColumns(rows: Cell[][], kind: ImportKind, overrides?: Record<string, number | null>): ColumnPlan | null {
  const { fields } = IMPORT_KINDS[kind];
  let headerRowIndex = findHeaderRow(rows, fields);
  // Headings we don't recognize: assume the first non-empty row is the
  // header and let the person pick the columns.
  if (headerRowIndex < 0) {
    headerRowIndex = rows.findIndex((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""));
  }
  if (headerRowIndex < 0) return null;
  const header = rows[headerRowIndex]!;
  const mapping = { ...autoMapColumns(header, fields), ...(overrides ?? {}) };
  return {
    headerRowIndex,
    headers: header.map((c) => (c === null || c === undefined ? "" : String(c).trim())),
    mapping,
    missing: missingRequired(mapping, fields),
  };
}

// ---------------------------------------------------------------------------
// Matching outside names to GradeLine records
// ---------------------------------------------------------------------------

export interface Candidates {
  employees: (MatchCandidate & { label: string })[];
  jobs: (MatchCandidate & { label: string })[];
  costCodes: (MatchCandidate & { label: string })[];
  remembered: { employee: Map<string, string>; job: Map<string, string>; cost_code: Map<string, string> };
}

export async function loadCandidates(supabase: Supabase, companyId: string): Promise<Candidates> {
  const [employments, jobs, codes, mappings] = await Promise.all([
    supabase
      .from("employments")
      .select("id, qb_employee_name, profiles(full_name)")
      .eq("company_id", companyId),
    supabase.from("jobs").select("id, number, name, qb_customer_job").eq("company_id", companyId).order("number"),
    supabase.from("cost_codes").select("id, code, name, qb_service_item").eq("company_id", companyId).order("code"),
    supabase.from("name_mappings").select("kind, source_key, target_id").eq("company_id", companyId),
  ]);

  const remembered: Candidates["remembered"] = { employee: new Map(), job: new Map(), cost_code: new Map() };
  for (const m of mappings.data ?? []) {
    remembered[m.kind as keyof Candidates["remembered"]]?.set(m.source_key, m.target_id);
  }

  return {
    employees: ((employments.data ?? []) as unknown as {
      id: string;
      qb_employee_name: string | null;
      profiles: { full_name: string } | null;
    }[])
      .map((e) => ({
        id: e.id,
        label: e.profiles?.full_name ?? e.qb_employee_name ?? "Unknown",
        names: [e.profiles?.full_name, e.qb_employee_name].filter((n): n is string => Boolean(n)),
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    jobs: (jobs.data ?? []).map((j) => {
      const qbJob = j.qb_customer_job?.split(":").pop();
      return {
        id: j.id,
        label: `${j.number ?? ""} ${j.name}`.trim(),
        names: [j.number, j.name, `${j.number ?? ""} ${j.name}`, j.qb_customer_job, qbJob].filter(
          (n): n is string => Boolean(n),
        ),
      };
    }),
    costCodes: (codes.data ?? []).map((c) => ({
      id: c.id,
      label: `${c.code} ${c.name}`,
      names: [c.code, c.name, `${c.code} ${c.name}`, c.qb_service_item].filter((n): n is string => Boolean(n)),
    })),
    remembered,
  };
}

// ---------------------------------------------------------------------------
// Saving an import
// ---------------------------------------------------------------------------

export interface ImportOutcome {
  batchId: string;
  imported: number;
  duplicates: number;
  problems: RowProblem[];
}

const CHUNK = 500;

async function insertChunks(supabase: Supabase, table: string, rows: Record<string, unknown>[]) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase.from(table).insert(rows.slice(i, i + CHUNK));
    if (error) throw new Error(error.message);
  }
}

function period(dates: string[]) {
  const sorted = [...dates].sort();
  return { period_start: sorted[0] ?? null, period_end: sorted[sorted.length - 1] ?? null };
}

export async function saveImport(
  supabase: Supabase,
  options: {
    companyId: string;
    timeZone: string;
    kind: ImportKind;
    fileName: string;
    rows: Cell[][];
    plan: ColumnPlan;
  },
): Promise<ImportOutcome> {
  const { companyId, kind, plan } = options;
  const dataRows = options.rows.slice(plan.headerRowIndex + 1);
  const firstRowNumber = plan.headerRowIndex + 2;
  const candidates = await loadCandidates(supabase, companyId);

  if (kind === "bt_time") {
    const result = readBuildertrendTime(dataRows, plan.mapping as ColumnMapping<BtTimeField>, {
      timeZone: options.timeZone,
      firstRowNumber,
    });

    // Skip rows that an earlier import already brought in (same person, job,
    // day, times and hours), so importing overlapping weeks is safe.
    const { period_start, period_end } = period(result.rows.map((r) => r.workDate));
    const existingKeys = new Set<string>();
    if (period_start && period_end) {
      const { data } = await supabase
        .from("imported_time_entries")
        .select("employee_name, job_name, work_date, clock_in, total_minutes")
        .eq("company_id", companyId)
        .gte("work_date", period_start)
        .lte("work_date", period_end);
      for (const r of data ?? []) {
        existingKeys.add(timeKey(r.employee_name, r.job_name, r.work_date, r.clock_in, r.total_minutes));
      }
    }
    const fresh = result.rows.filter(
      (r) => !existingKeys.has(timeKey(r.employee, r.job, r.workDate, r.clockIn, r.totalMinutes)),
    );

    const batchId = await createBatch(supabase, {
      companyId,
      kind,
      fileName: options.fileName,
      rowCount: fresh.length,
      problems: result.problems,
      mapping: plan.mapping,
      ...period(fresh.map((r) => r.workDate)),
    });

    await insertChunks(
      supabase,
      "imported_time_entries",
      fresh.map((r) => ({
        batch_id: batchId,
        company_id: companyId,
        source_row: r.row,
        employee_name: r.employee,
        employment_id: matchName(r.employee, candidates.employees, candidates.remembered.employee),
        job_name: r.job,
        job_id: matchName(r.job, candidates.jobs, candidates.remembered.job),
        cost_code_name: r.costCode,
        cost_code_id: r.costCode ? matchName(r.costCode, candidates.costCodes, candidates.remembered.cost_code) : null,
        work_date: r.workDate,
        clock_in: r.clockIn,
        clock_out: r.clockOut,
        break_minutes: r.breakMinutes,
        total_minutes: r.totalMinutes,
        regular_minutes: r.regularMinutes,
        overtime_minutes: r.overtimeMinutes,
        notes: r.notes,
        approved: r.approved,
      })),
    ).catch(async (error: Error) => {
      await supabase.from("import_batches").delete().eq("id", batchId);
      throw error;
    });

    return { batchId, imported: fresh.length, duplicates: result.rows.length - fresh.length, problems: result.problems };
  }

  const result = readBuildertrendSchedule(dataRows, plan.mapping as ColumnMapping<BtScheduleField>, { firstRowNumber });
  const batchId = await createBatch(supabase, {
    companyId,
    kind,
    fileName: options.fileName,
    rowCount: result.rows.length,
    problems: result.problems,
    mapping: plan.mapping,
    ...period(result.rows.flatMap((r) => [r.startDate, r.endDate])),
  });

  await insertChunks(
    supabase,
    "schedule_items",
    result.rows.map((r) => ({
      company_id: companyId,
      batch_id: batchId,
      source: "buildertrend",
      job_name: r.job,
      job_id: r.job ? matchName(r.job, candidates.jobs, candidates.remembered.job) : null,
      title: r.title,
      start_date: r.startDate,
      end_date: r.endDate,
      assigned_to: r.assignedTo,
      percent_complete: r.percentComplete,
      phase: r.phase,
      notes: r.notes,
    })),
  ).catch(async (error: Error) => {
    await supabase.from("import_batches").delete().eq("id", batchId);
    throw error;
  });

  return { batchId, imported: result.rows.length, duplicates: 0, problems: result.problems };
}

function timeKey(employee: string, job: string, date: string, clockIn: string | null, minutes: number) {
  const start = clockIn ? new Date(clockIn).toISOString() : "";
  return [normalizeName(employee), normalizeName(job), date, start, minutes].join("|");
}

async function createBatch(
  supabase: Supabase,
  b: {
    companyId: string;
    kind: ImportKind;
    fileName: string;
    rowCount: number;
    problems: RowProblem[];
    mapping: ColumnMapping;
    period_start: string | null;
    period_end: string | null;
  },
): Promise<string> {
  const { data, error } = await supabase
    .from("import_batches")
    .insert({
      company_id: b.companyId,
      kind: b.kind,
      file_name: b.fileName,
      row_count: b.rowCount,
      problems: b.problems,
      column_mapping: b.mapping,
      period_start: b.period_start,
      period_end: b.period_end,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}
