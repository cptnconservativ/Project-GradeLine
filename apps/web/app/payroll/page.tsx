import { addDays, formatHoursMinutes } from "@gradeline/core";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadPayroll } from "@/lib/payroll";
import { parseWeek } from "@/lib/timesheets";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../site-header";
import { ExportButton, QbNameForm, UndoExportButton } from "./payroll-controls";

/**
 * Payroll export (docs/first-steps.md Step 8, item 7): one company, one
 * workweek of approved time → a QuickBooks Desktop timesheet file (IIF) and a
 * CSV backup. Office staff and admins only.
 */
export default function PayrollPage(props: PageProps<"/payroll">) {
  return (
    <>
      <SiteHeader current="payroll" />
      <main className="mx-auto w-full max-w-6xl p-6">
        <Suspense fallback={<p className="text-slate-500">Loading payroll…</p>}>
          <Payroll searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}

const KIND_LABEL = {
  employee: "Employee",
  job: "Customer:Job",
  service_item: "Service item (cost code)",
} as const;

function formatDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "numeric", day: "numeric", year: "2-digit" });
}

async function Payroll({ searchParams }: Pick<PageProps<"/payroll">, "searchParams">) {
  await connection();
  const params = await searchParams;
  const supabase = await createClient();
  const view = await loadPayroll(supabase, {
    companyId: typeof params.company === "string" ? params.company : undefined,
    week: parseWeek(params.week),
  });
  if ("error" in view) return <p className="text-slate-700">{view.error}</p>;

  const { sheet, plan, exports, suggestions } = view;
  const { company, companies, weekStart } = sheet;
  const href = (companyId: string, week: string) => `/payroll?company=${companyId}&week=${week}`;
  const ready = plan.people.filter((p) => p.status === "ready");
  const done = typeof params.done === "string" ? exports.find((e) => e.id === params.done) : undefined;
  const blocking = plan.missing.filter((m) => m.blocking);
  const warnings = plan.missing.filter((m) => !m.blocking);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Payroll export</h1>
        <div className="flex gap-1">
          {companies.map((c) => (
            <Link
              key={c.id}
              href={href(c.id, weekStart)}
              className={`rounded-md px-3 py-1.5 text-sm font-bold ${c.id === company.id ? "text-white" : "bg-white text-slate-700 ring-1 ring-slate-300"}`}
              style={c.id === company.id ? { backgroundColor: c.color } : undefined}
            >
              {c.short_name}
            </Link>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <Link href={href(company.id, addDays(weekStart, -7))} className="rounded-md bg-white px-3 py-1.5 ring-1 ring-slate-300">
            ‹ Previous week
          </Link>
          <span className="font-semibold">Week of {formatDay(weekStart)}</span>
          <Link href={href(company.id, addDays(weekStart, 7))} className="rounded-md bg-white px-3 py-1.5 ring-1 ring-slate-300">
            Next week ›
          </Link>
        </div>
      </div>

      {done && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-green-50 p-4 text-green-900 ring-1 ring-green-200">
          <span className="font-semibold">
            Exported {done.entry_count} shifts ({formatHoursMinutes(done.regular_minutes)} regular, {formatHoursMinutes(done.overtime_minutes)} overtime).
          </span>
          <a href={`/payroll/exports/${done.id}/iif`} className="rounded-md bg-green-700 px-3 py-1.5 text-sm font-semibold text-white">
            Download QuickBooks file (.iif)
          </a>
          <a href={`/payroll/exports/${done.id}/csv`} className="text-sm underline">
            Download CSV backup
          </a>
        </div>
      )}

      <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
        <p className="font-semibold">Draft: test with a copy of the company file first.</p>
        <p>
          The QuickBooks file has not yet been checked against your real company file. Until it has, import it only into a{" "}
          <strong>copy</strong> (File → Utilities → Import → IIF Files), check the timesheets in QuickBooks, then run payroll as usual.
          Overtime is sent as separate lines using the payroll items <strong>{company.qb_regular_payroll_item}</strong> and{" "}
          <strong>{company.qb_overtime_payroll_item}</strong>.
        </p>
      </div>

      {blocking.length + warnings.length > 0 && (
        <section className="rounded-lg bg-white p-4 shadow-sm">
          <h2 className="font-semibold">QuickBooks names to fill in</h2>
          <p className="mb-3 text-sm text-slate-600">
            QuickBooks matches by exact name. A name it doesn&apos;t know creates a new list entry or stops the import.
            {suggestions.employee.length === 0 &&
              " Tip: import your QuickBooks lists (Imports → QuickBooks lists) to pick names from a list."}
          </p>
          <ul className="flex flex-col gap-3">
            {[...blocking, ...warnings].map((m) => (
              <li key={`${m.kind}:${m.id}`} className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                <span className={`rounded px-2 py-0.5 text-xs font-bold ${m.blocking ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}>
                  {m.blocking ? "Needed" : "Optional"}
                </span>
                <span className="w-72 text-sm">
                  <span className="text-slate-500">{KIND_LABEL[m.kind]}:</span> {m.label}
                </span>
                <QbNameForm kind={m.kind} id={m.id} defaultName={m.kind === "employee" ? m.label : ""} suggestions={suggestions[m.kind]} />
              </li>
            ))}
          </ul>
          {warnings.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">Optional: without a service item the hours still go to payroll, but QuickBooks can&apos;t cost them to a phase of the job.</p>
          )}
        </section>
      )}

      <section className="overflow-hidden rounded-lg bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div>
            <h2 className="font-semibold">Who&apos;s ready</h2>
            <p className="text-sm text-slate-600">
              A person goes out only when their whole week is approved, so overtime lands on the right shifts.
            </p>
          </div>
          <ExportButton
            companyId={company.id}
            week={weekStart}
            disabled={!plan.canExport}
            label={
              ready.length
                ? `Export ${ready.length} ${ready.length === 1 ? "person" : "people"}: ${formatHoursMinutes(plan.regularMinutes)} reg, ${formatHoursMinutes(plan.overtimeMinutes)} OT`
                : "Nothing ready to export"
            }
          />
        </div>
        {plan.people.length === 0 ? (
          <p className="p-4 text-slate-600">No time this week.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 text-right font-medium">Regular</th>
                <th className="px-4 py-2 text-right font-medium">Overtime</th>
              </tr>
            </thead>
            <tbody>
              {plan.people.map((p) => (
                <tr key={p.userId} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-medium">{p.name}</td>
                  <td className="px-4 py-2">
                    {p.status === "ready" && <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">Ready</span>}
                    {p.status === "exported" && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">Already exported</span>}
                    {p.status === "not_ready" && (
                      <span className="text-xs">
                        <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-900">Not ready</span>{" "}
                        {p.reason} ·{" "}
                        <Link href={`/timesheets?company=${company.id}&week=${weekStart}`} className="underline">
                          open timesheet
                        </Link>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right font-mono">{p.status === "ready" ? formatHoursMinutes(p.regularMinutes) : ""}</td>
                  <td className={`px-4 py-2 text-right font-mono ${p.overtimeMinutes ? "font-bold text-amber-700" : ""}`}>
                    {p.status === "ready" ? formatHoursMinutes(p.overtimeMinutes) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-lg bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold">Past exports ({company.short_name})</h2>
        {exports.length === 0 ? (
          <p className="text-sm text-slate-600">None yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-slate-600">
              <tr>
                <th className="py-1 font-medium">Week of</th>
                <th className="py-1 font-medium">Exported</th>
                <th className="py-1 text-right font-medium">Shifts</th>
                <th className="py-1 text-right font-medium">Regular</th>
                <th className="py-1 text-right font-medium">Overtime</th>
                <th className="py-1 font-medium" />
              </tr>
            </thead>
            <tbody>
              {exports.map((e) => (
                <tr key={e.id} className={`border-t border-slate-100 ${e.undone_at ? "text-slate-400 line-through" : ""}`}>
                  <td className="py-1.5">
                    <Link href={href(company.id, e.week_start)} className="underline">
                      {formatDay(e.week_start)}
                    </Link>
                  </td>
                  <td className="py-1.5">
                    {new Date(e.created_at).toLocaleString("en-US", { timeZone: company.time_zone, dateStyle: "short", timeStyle: "short" })} by{" "}
                    {e.creator?.full_name ?? "?"}
                    {e.undone_at && <span className="ml-1 no-underline">(undone by {e.undoer?.full_name ?? "?"})</span>}
                  </td>
                  <td className="py-1.5 text-right">{e.entry_count}</td>
                  <td className="py-1.5 text-right font-mono">{formatHoursMinutes(e.regular_minutes)}</td>
                  <td className="py-1.5 text-right font-mono">{formatHoursMinutes(e.overtime_minutes)}</td>
                  <td className="py-1.5">
                    {!e.undone_at && (
                      <div className="flex items-center justify-end gap-3">
                        <a href={`/payroll/exports/${e.id}/iif`} className="text-blue-700 underline">.iif</a>
                        <a href={`/payroll/exports/${e.id}/csv`} className="text-blue-700 underline">.csv</a>
                        <UndoExportButton exportId={e.id} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
