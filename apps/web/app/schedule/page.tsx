import { addDays, localDate, weekdayOf } from "@gradeline/core";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAccess } from "@/lib/access";
import { formatDay, loadJobSchedule, type JobSchedule } from "@/lib/schedule";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../site-header";
import { removeHoliday } from "./actions";
import { HolidayForm, PrintButton } from "./lookahead-controls";

/**
 * 3-week look-ahead: what every crew and sub is doing over the next three
 * weeks, across all jobs you can see. Group by crew (default) or by job.
 * Printable. Field crews can see it too.
 */
export default function LookAheadPage(props: PageProps<"/schedule">) {
  return (
    <>
      <div className="print:hidden">
        <SiteHeader current="schedule" />
      </div>
      <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 p-6 print:p-0">
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <LookAhead searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}

interface Row {
  key: string;
  group: string;
  jobId: string;
  jobLabel: string;
  company: { short_name: string; color: string };
  title: string;
  crew: string;
  critical: boolean;
  status: string;
  start: string;
  finish: string;
  days: Set<string>;
}

async function LookAhead({ searchParams }: Pick<PageProps<"/schedule">, "searchParams">) {
  await connection();
  const query = await searchParams;
  const byJob = query.group === "job";
  const supabase = await createClient();
  const access = await getAccess(supabase);

  const [companiesResult, jobsResult, holidaysResult] = await Promise.all([
    supabase.from("companies").select("id, short_name, color, time_zone").order("name"),
    supabase.from("jobs").select("id, schedule_items!inner(id)").in("status", ["active", "scheduled", "bidding", "on_hold"]),
    supabase.from("company_holidays").select("id, company_id, day, name").gte("day", addDays(localDate(new Date(), "America/Chicago"), -1)).order("day"),
  ]);
  const companies = (companiesResult.data ?? []) as { id: string; short_name: string; color: string; time_zone: string }[];
  const tz = companies[0]?.time_zone ?? "America/Chicago";
  const today = localDate(new Date(), tz);
  const offset = typeof query.week === "string" ? Math.max(-8, Math.min(26, Number(query.week) || 0)) : 0;
  const monday = addDays(addDays(today, -((weekdayOf(today) + 6) % 7)), offset * 7);
  const window = Array.from({ length: 21 }, (_, i) => addDays(monday, i));
  const windowEnd = window[window.length - 1]!;

  const schedules = (
    await Promise.all(((jobsResult.data ?? []) as { id: string }[]).map((j) => loadJobSchedule(supabase, j.id, { canSeeCosts: false })))
  ).filter((s): s is JobSchedule => s !== null);

  const rows: Row[] = [];
  for (const s of schedules) {
    for (const a of s.activities) {
      if (a.status === "done" || a.finish < monday || a.start > windowEnd) continue;
      const days = new Set(window.filter((d) => d >= a.start && d <= a.finish && (a.duration > 0 ? s.calendar.isWorkDay(d) : d === a.start)));
      if (days.size === 0) continue;
      const jobLabel = `${s.job.number ?? ""} ${s.job.name}`.trim();
      rows.push({
        key: a.id,
        group: byJob ? jobLabel : a.assignedTo || "Not assigned",
        jobId: s.job.id,
        jobLabel,
        company: s.job.company,
        title: a.title,
        crew: a.assignedTo || "Not assigned",
        critical: a.critical,
        status: a.status,
        start: a.start,
        finish: a.finish,
        days,
      });
    }
  }
  rows.sort((a, b) => (a.group === "Not assigned" ? 1 : 0) - (b.group === "Not assigned" ? 1 : 0) || a.group.localeCompare(b.group) || a.start.localeCompare(b.start));
  const groups = [...new Set(rows.map((r) => r.group))];
  const holidays = (holidaysResult.data ?? []) as { id: string; company_id: string; day: string; name: string }[];
  const holidayOn = new Map(holidays.map((h) => [h.day, h.name]));
  const managedCompanies = companies.filter((c) => access?.canManage(c.id));

  const link = (params: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== 0 && v !== "") q.set(k, String(v));
    const s = q.toString();
    return s ? `/schedule?${s}` : "/schedule";
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">3-week look-ahead</h1>
          <p className="text-sm text-slate-600">
            {formatDay(monday, true)} to {formatDay(windowEnd, true)} · all jobs you can see · red = critical path
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
          <Link href={link({ group: byJob ? "job" : undefined, week: offset - 1 })} className="rounded border border-slate-300 bg-white px-3 py-1.5">
            ‹ Week before
          </Link>
          {offset !== 0 && (
            <Link href={link({ group: byJob ? "job" : undefined })} className="rounded border border-slate-300 bg-white px-3 py-1.5">
              This week
            </Link>
          )}
          <Link href={link({ group: byJob ? "job" : undefined, week: offset + 1 })} className="rounded border border-slate-300 bg-white px-3 py-1.5">
            Week after ›
          </Link>
          <span className="mx-2 text-slate-400">|</span>
          <Link href={link({ week: offset })} className={`rounded px-3 py-1.5 ${!byJob ? "bg-slate-900 text-white" : "border border-slate-300 bg-white"}`}>
            By crew
          </Link>
          <Link href={link({ group: "job", week: offset })} className={`rounded px-3 py-1.5 ${byJob ? "bg-slate-900 text-white" : "border border-slate-300 bg-white"}`}>
            By job
          </Link>
          <PrintButton />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg bg-white p-4 text-sm text-slate-600 shadow-sm">Nothing scheduled in these three weeks.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg bg-white shadow-sm print:shadow-none">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600">
                <th className="sticky left-0 min-w-64 bg-slate-50 px-3 py-2 font-medium">{byJob ? "Activity (crew)" : "Activity (job)"}</th>
                {window.map((d) => {
                  const weekend = weekdayOf(d) === 0 || weekdayOf(d) === 6;
                  return (
                    <th
                      key={d}
                      title={holidayOn.get(d)}
                      className={`border-l border-slate-200 px-0 py-1 text-center font-medium ${weekend ? "w-5 bg-slate-100" : "w-9"} ${weekdayOf(d) === 1 ? "border-l-2 border-l-slate-400" : ""} ${d === today ? "bg-red-100 text-red-800" : holidayOn.has(d) ? "bg-amber-100" : ""}`}
                    >
                      <div>{weekend ? "" : "SMTWTFS"[weekdayOf(d)]}</div>
                      <div>{weekend ? "" : `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g} className="border-t-2 border-slate-300">
                <tr>
                  <td colSpan={window.length + 1} className="sticky left-0 bg-slate-100 px-3 py-1.5 text-sm font-bold">
                    {g}
                  </td>
                </tr>
                {rows
                  .filter((r) => r.group === g)
                  .map((r) => (
                    <tr key={r.key} className="border-t border-slate-100">
                      <td className="sticky left-0 bg-white px-3 py-1.5">
                        <div className={r.critical ? "font-semibold text-red-800" : "font-medium"}>
                          {r.title}
                          {r.status === "in_progress" && <span className="ml-1 text-[10px] text-green-700">(underway)</span>}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <span className="rounded px-1 font-bold text-white" style={{ backgroundColor: r.company.color }}>
                            {r.company.short_name}
                          </span>
                          <Link href={`/jobs/${r.jobId}/schedule`} className="underline print:no-underline">
                            {byJob ? r.crew : r.jobLabel}
                          </Link>
                        </div>
                      </td>
                      {window.map((d) => {
                        const weekend = weekdayOf(d) === 0 || weekdayOf(d) === 6;
                        const on = r.days.has(d);
                        return (
                          <td key={d} className={`border-l border-slate-100 p-0.5 ${weekend ? "bg-slate-50" : ""} ${weekdayOf(d) === 1 ? "border-l-2 border-l-slate-400" : ""}`}>
                            {on && (
                              <div
                                className={`h-5 rounded-sm print:border print:border-black ${r.critical ? "bg-red-500" : "bg-blue-500"}`}
                                title={`${r.title}: ${formatDay(r.start)} – ${formatDay(r.finish)}`}
                              />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
              </tbody>
            ))}
          </table>
        </div>
      )}

      {managedCompanies.length > 0 && (
        <details className="rounded-lg bg-white p-4 shadow-sm print:hidden">
          <summary className="cursor-pointer font-semibold">Company holidays (office)</summary>
          <p className="mt-2 text-xs text-slate-500">Holidays aren&apos;t work days on any job&apos;s schedule. Upcoming:</p>
          <ul className="my-2 flex flex-wrap gap-2 text-sm">
            {holidays
              .filter((h) => managedCompanies.some((c) => c.id === h.company_id))
              .map((h) => (
                <li key={h.id} className="flex items-center gap-2 rounded bg-amber-50 px-2 py-1">
                  <span className="text-xs font-bold">{companies.find((c) => c.id === h.company_id)?.short_name}</span>
                  {formatDay(h.day, true)} {h.name}
                  <form action={removeHoliday}>
                    <input type="hidden" name="holidayId" value={h.id} />
                    <button className="text-xs text-slate-500 underline">remove</button>
                  </form>
                </li>
              ))}
          </ul>
          <HolidayForm companies={managedCompanies.map((c) => ({ id: c.id, short_name: c.short_name }))} />
        </details>
      )}
    </>
  );
}
