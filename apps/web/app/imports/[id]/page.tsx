import { addDays, formatHoursMinutes, localDate, workedMinutes } from "@gradeline/core";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { IMPORT_KINDS, loadCandidates, type ImportKind } from "@/lib/imports";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../../site-header";
import { DeleteImportButton, MatchForm } from "./review-controls";

/**
 * Review one Buildertrend import:
 *  - match names GradeLine didn't recognize (remembered for next time),
 *  - time: hours by employee (side by side with GradeLine's own time for the
 *    same dates: the parallel-run check), by job, and by job and cost code
 *    (job costing),
 *  - schedule: the imported items by job.
 */
export default function ImportReviewPage(props: PageProps<"/imports/[id]">) {
  return (
    <>
      <SiteHeader current="imports" />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
        <Link href="/imports" className="text-sm text-slate-600 underline">
          ‹ All imports
        </Link>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <Review params={props.params} />
        </Suspense>
      </main>
    </>
  );
}

interface Batch {
  id: string;
  company_id: string;
  kind: ImportKind;
  file_name: string;
  row_count: number;
  problems: { row: number; message: string }[];
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  companies: { name: string; short_name: string; color: string; time_zone: string } | null;
}

async function Review({ params }: Pick<PageProps<"/imports/[id]">, "params">) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("import_batches")
    .select("id, company_id, kind, file_name, row_count, problems, period_start, period_end, created_at, companies(name, short_name, color, time_zone)")
    .eq("id", id)
    .maybeSingle();
  const batch = data as unknown as Batch | null;
  if (!batch) return <p className="text-slate-700">This import doesn&apos;t exist, or you can&apos;t see it.</p>;

  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <span className="rounded px-2 py-0.5 text-sm font-bold text-white" style={{ backgroundColor: batch.companies?.color }}>
              {batch.companies?.short_name}
            </span>
            {batch.file_name}
          </h1>
          <p className="text-sm text-slate-600">
            {IMPORT_KINDS[batch.kind].label} · {batch.row_count} rows
            {batch.period_start && ` · ${formatDate(batch.period_start)} to ${formatDate(batch.period_end!)}`}
          </p>
        </div>
        <div className="ml-auto">
          <DeleteImportButton batchId={batch.id} rows={batch.row_count} />
        </div>
      </div>

      {batch.problems.length > 0 && (
        <details className="rounded-lg bg-amber-50 p-4 text-sm">
          <summary className="cursor-pointer font-medium text-amber-900">
            {batch.problems.length} row{batch.problems.length === 1 ? "" : "s"} couldn&apos;t be imported (click to see why)
          </summary>
          <ul className="mt-2 list-disc pl-6 text-amber-900">
            {batch.problems.slice(0, 200).map((p) => (
              <li key={p.row}>
                Row {p.row}: {p.message}
              </li>
            ))}
          </ul>
        </details>
      )}

      {batch.kind === "bt_time" ? <TimeReview batch={batch} /> : <ScheduleReview batch={batch} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

interface ImportedRow {
  id: string;
  source_row: number;
  employee_name: string;
  employment_id: string | null;
  job_name: string;
  job_id: string | null;
  cost_code_name: string | null;
  cost_code_id: string | null;
  work_date: string;
  clock_in: string | null;
  clock_out: string | null;
  break_minutes: number;
  total_minutes: number;
  overtime_minutes: number | null;
  notes: string | null;
  approved: boolean | null;
}

async function TimeReview({ batch }: { batch: Batch }) {
  const supabase = await createClient();
  const tz = batch.companies?.time_zone ?? "America/Chicago";
  const [rowsResult, candidates] = await Promise.all([
    supabase
      .from("imported_time_entries")
      .select(
        "id, source_row, employee_name, employment_id, job_name, job_id, cost_code_name, cost_code_id, work_date, clock_in, clock_out, break_minutes, total_minutes, overtime_minutes, notes, approved",
      )
      .eq("batch_id", batch.id)
      .order("work_date")
      .order("employee_name"),
    loadCandidates(supabase, batch.company_id),
  ]);
  const rows = (rowsResult.data ?? []) as ImportedRow[];

  const employeeLabel = new Map(candidates.employees.map((c) => [c.id, c.label]));
  const jobLabel = new Map(candidates.jobs.map((c) => [c.id, c.label]));
  const codeLabel = new Map(candidates.costCodes.map((c) => [c.id, c.label]));

  // GradeLine's own time for the same people and dates (parallel-run check).
  const gradelineByEmployment = new Map<string, number>();
  if (batch.period_start && batch.period_end) {
    const { data } = await supabase
      .from("time_entries")
      .select("employment_id, clock_in, clock_out, break_minutes")
      .eq("company_id", batch.company_id)
      .not("clock_out", "is", null)
      .gte("clock_in", `${batch.period_start}T00:00:00Z`)
      // Wide UTC window; the exact local-date filter is below.
      .lt("clock_in", `${addDays(batch.period_end, 1)}T12:00:00Z`);
    for (const t of data ?? []) {
      const day = localDate(t.clock_in, tz);
      if (day < batch.period_start || day > batch.period_end) continue;
      gradelineByEmployment.set(
        t.employment_id,
        (gradelineByEmployment.get(t.employment_id) ?? 0) + workedMinutes(t.clock_in, t.clock_out!, t.break_minutes),
      );
    }
  }

  const unmatched = (kind: "employee" | "job" | "cost_code") => {
    const totals = new Map<string, { count: number; minutes: number }>();
    for (const r of rows) {
      const name = kind === "employee" ? r.employee_name : kind === "job" ? r.job_name : r.cost_code_name;
      const id = kind === "employee" ? r.employment_id : kind === "job" ? r.job_id : r.cost_code_id;
      if (!name || id) continue;
      const t = totals.get(name) ?? { count: 0, minutes: 0 };
      t.count++;
      t.minutes += r.total_minutes;
      totals.set(name, t);
    }
    return [...totals.entries()].sort((a, b) => b[1].minutes - a[1].minutes);
  };
  const unmatchedEmployees = unmatched("employee");
  const unmatchedJobs = unmatched("job");
  const unmatchedCodes = unmatched("cost_code");
  const totalUnmatched = unmatchedEmployees.length + unmatchedJobs.length + unmatchedCodes.length;

  const sum = <K,>(key: (r: ImportedRow) => K) => {
    const totals = new Map<K, number>();
    for (const r of rows) totals.set(key(r), (totals.get(key(r)) ?? 0) + r.total_minutes);
    return totals;
  };
  const byEmployee = [...sum((r) => r.employment_id ?? `?${r.employee_name}`).entries()].sort((a, b) => b[1] - a[1]);
  const byJob = [...sum((r) => r.job_id ?? `?${r.job_name}`).entries()].sort((a, b) => b[1] - a[1]);
  const byJobCode = [
    ...sum((r) => `${r.job_id ?? `?${r.job_name}`}|${r.cost_code_id ?? `?${r.cost_code_name ?? ""}`}`).entries(),
  ].sort((a, b) => a[0].localeCompare(b[0]));
  const total = rows.reduce((s, r) => s + r.total_minutes, 0);

  const nameOf = (key: string, labels: Map<string, string>) => (key.startsWith("?") ? `${key.slice(1) || "(none)"} (not matched)` : labels.get(key) ?? key);

  return (
    <>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Hours in this file" value={formatHoursMinutes(total)} />
        <Stat label="Shifts" value={String(rows.length)} />
        <Stat label="People" value={String(byEmployee.length)} />
        <Stat label="Names to match" value={String(totalUnmatched)} tone={totalUnmatched ? "amber" : undefined} />
      </section>

      {totalUnmatched > 0 && (
        <Card title="Match names GradeLine doesn't recognize">
          <p className="px-4 pt-3 text-sm text-slate-600">
            Matches are remembered, so the next import fills them in automatically.
          </p>
          <MatchTable title="People" companyId={batch.company_id} kind="employee" items={unmatchedEmployees} options={candidates.employees} />
          <MatchTable title="Jobs" companyId={batch.company_id} kind="job" items={unmatchedJobs} options={candidates.jobs} />
          <MatchTable title="Cost codes" companyId={batch.company_id} kind="cost_code" items={unmatchedCodes} options={candidates.costCodes} />
        </Card>
      )}

      <Card title="Hours by person: Buildertrend vs GradeLine (same dates)">
        <Table head={["Person", "Buildertrend", "GradeLine", "Difference"]}>
          {byEmployee.map(([key, minutes]) => {
            const gl = key.startsWith("?") ? null : gradelineByEmployment.get(key) ?? 0;
            const diff = gl === null ? null : gl - minutes;
            return (
              <tr key={key}>
                <td className="px-4 py-2">{nameOf(key, employeeLabel)}</td>
                <td className="px-4 py-2 font-mono">{formatHoursMinutes(minutes)}</td>
                <td className="px-4 py-2 font-mono">{gl === null ? "–" : formatHoursMinutes(gl)}</td>
                <td className={`px-4 py-2 font-mono ${diff ? "font-semibold text-amber-700" : "text-slate-500"}`}>
                  {diff === null ? "match the name first" : diff === 0 ? "same" : `${diff > 0 ? "+" : "−"}${formatHoursMinutes(Math.abs(diff))}`}
                </td>
              </tr>
            );
          })}
        </Table>
        <p className="px-4 pb-3 text-xs text-slate-500">
          During the pilot, crews clock in on both systems. A difference means someone missed a punch in one of them.
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Hours by job">
          <Table head={["Job", "Hours"]}>
            {byJob.map(([key, minutes]) => (
              <tr key={key}>
                <td className="px-4 py-2">
                  {key.startsWith("?") ? nameOf(key, jobLabel) : <Link className="text-blue-700 underline" href={`/jobs/${key}`}>{jobLabel.get(key)}</Link>}
                </td>
                <td className="px-4 py-2 font-mono">{formatHoursMinutes(minutes)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Job costing: hours by job and cost code">
          <Table head={["Job", "Cost code", "Hours"]}>
            {byJobCode.map(([key, minutes]) => {
              const [job, code] = key.split("|") as [string, string];
              return (
                <tr key={key}>
                  <td className="px-4 py-2">{nameOf(job, jobLabel)}</td>
                  <td className="px-4 py-2">{nameOf(code, codeLabel)}</td>
                  <td className="px-4 py-2 font-mono">{formatHoursMinutes(minutes)}</td>
                </tr>
              );
            })}
          </Table>
        </Card>
      </div>

      <Card title={`Shifts (${rows.length})`}>
        <Table head={["Row", "Date", "Person", "Job", "Cost code", "In", "Out", "Break", "Hours", "Approved", "Notes"]}>
          {rows.slice(0, 500).map((r) => (
            <tr key={r.id}>
              <td className="px-3 py-1.5 text-slate-500">{r.source_row}</td>
              <td className="whitespace-nowrap px-3 py-1.5">{formatDate(r.work_date)}</td>
              <td className="px-3 py-1.5">{r.employment_id ? employeeLabel.get(r.employment_id) : <Unmatched name={r.employee_name} />}</td>
              <td className="px-3 py-1.5">{r.job_id ? jobLabel.get(r.job_id) : <Unmatched name={r.job_name} />}</td>
              <td className="px-3 py-1.5">
                {r.cost_code_id ? codeLabel.get(r.cost_code_id) : r.cost_code_name ? <Unmatched name={r.cost_code_name} /> : "–"}
              </td>
              <td className="whitespace-nowrap px-3 py-1.5">{r.clock_in ? formatClock(r.clock_in, tz) : "–"}</td>
              <td className="whitespace-nowrap px-3 py-1.5">{r.clock_out ? formatClock(r.clock_out, tz) : "–"}</td>
              <td className="px-3 py-1.5">{r.break_minutes ? `${r.break_minutes}m` : "–"}</td>
              <td className="px-3 py-1.5 font-mono">{formatHoursMinutes(r.total_minutes)}</td>
              <td className="px-3 py-1.5">{r.approved === null ? "–" : r.approved ? "Yes" : "No"}</td>
              <td className="px-3 py-1.5 text-xs text-slate-600">{r.notes}</td>
            </tr>
          ))}
        </Table>
        {rows.length > 500 && <p className="px-4 pb-3 text-xs text-slate-500">Showing the first 500 shifts.</p>}
      </Card>
    </>
  );
}

function MatchTable({
  title,
  companyId,
  kind,
  items,
  options,
}: {
  title: string;
  companyId: string;
  kind: "employee" | "job" | "cost_code";
  items: [string, { count: number; minutes: number }][];
  options: { id: string; label: string }[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="px-4 py-3">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <table className="w-full text-left text-sm">
        <tbody className="divide-y divide-slate-100">
          {items.map(([name, t]) => (
            <tr key={name}>
              <td className="py-1.5 pr-4 font-medium">{name}</td>
              <td className="py-1.5 pr-4 text-slate-500">
                {t.count} shift{t.count === 1 ? "" : "s"}, {formatHoursMinutes(t.minutes)}
              </td>
              <td className="py-1.5">
                <MatchForm companyId={companyId} kind={kind} sourceName={name} options={options} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

interface ScheduleRow {
  id: string;
  job_id: string | null;
  job_name: string | null;
  title: string;
  start_date: string;
  end_date: string;
  assigned_to: string | null;
  percent_complete: number | null;
  phase: string | null;
}

async function ScheduleReview({ batch }: { batch: Batch }) {
  const supabase = await createClient();
  const [itemsResult, candidates] = await Promise.all([
    supabase
      .from("schedule_items")
      .select("id, job_id, job_name, title, start_date, end_date, assigned_to, percent_complete, phase")
      .eq("batch_id", batch.id)
      .order("start_date"),
    loadCandidates(supabase, batch.company_id),
  ]);
  const items = (itemsResult.data ?? []) as ScheduleRow[];
  const jobLabel = new Map(candidates.jobs.map((c) => [c.id, c.label]));

  const unmatched = new Map<string, { count: number; minutes: number }>();
  for (const item of items) {
    if (item.job_id || !item.job_name) continue;
    const u = unmatched.get(item.job_name) ?? { count: 0, minutes: 0 };
    u.count++;
    unmatched.set(item.job_name, u);
  }

  const groups = new Map<string, ScheduleRow[]>();
  for (const item of items) {
    const key = item.job_id ?? `?${item.job_name ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return (
    <>
      {unmatched.size > 0 && (
        <Card title="Match jobs GradeLine doesn't recognize">
          <div className="px-4 py-3">
            <table className="w-full text-left text-sm">
              <tbody className="divide-y divide-slate-100">
                {[...unmatched.entries()].map(([name, u]) => (
                  <tr key={name}>
                    <td className="py-1.5 pr-4 font-medium">{name}</td>
                    <td className="py-1.5 pr-4 text-slate-500">{u.count} items</td>
                    <td className="py-1.5">
                      <MatchForm companyId={batch.company_id} kind="job" sourceName={name} options={candidates.jobs} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {[...groups.entries()].map(([key, group]) => (
        <Card
          key={key}
          title={
            key.startsWith("?") ? (
              `${key.slice(1) || "No job"} (not matched)`
            ) : (
              <Link className="text-blue-700 underline" href={`/jobs/${key}`}>
                {jobLabel.get(key)}
              </Link>
            )
          }
        >
          <Table head={["Item", "Phase", "Start", "End", "Assigned", "Done"]}>
            {group.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2">{item.title}</td>
                <td className="px-4 py-2 text-slate-600">{item.phase}</td>
                <td className="whitespace-nowrap px-4 py-2">{formatDate(item.start_date)}</td>
                <td className="whitespace-nowrap px-4 py-2">{formatDate(item.end_date)}</td>
                <td className="px-4 py-2 text-slate-600">{item.assigned_to}</td>
                <td className="px-4 py-2">{item.percent_complete === null ? "–" : `${item.percent_complete}%`}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

function Card({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg bg-white shadow-sm">
      <h2 className="border-b border-slate-100 px-4 py-3 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-600">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

function Unmatched({ name }: { name: string }) {
  return <span className="rounded bg-amber-100 px-1.5 text-amber-900">{name}</span>;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "amber" }) {
  return (
    <div className="rounded-lg bg-white px-4 py-3 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-xl font-bold ${tone === "amber" ? "text-amber-700" : ""}`}>{value}</div>
    </div>
  );
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "numeric", day: "numeric" }).format(
    new Date(`${iso}T12:00:00Z`),
  );
}

function formatClock(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
