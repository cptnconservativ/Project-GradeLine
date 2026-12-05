import { addDays, formatHoursMinutes, utcToZonedTime } from "@gradeline/core";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { loadShiftOptions, loadTimesheet, parseWeek, type Timesheet, type TimesheetEntry } from "@/lib/timesheets";
import { SiteHeader } from "../site-header";
import { AddShiftForm, ApproveAllButton, EntryActions, ShiftOptionsProvider } from "./entry-actions";

/**
 * Weekly timesheet approval (docs/first-steps.md Step 8, item 6).
 *
 * One company and one workweek at a time, grouped by employee, with weekly
 * overtime over 40 hours from @gradeline/core and flags for things to check.
 * Office staff and admins approve; foremen can view.
 */
export default function TimesheetsPage(props: PageProps<"/timesheets">) {
  return (
    <>
      <SiteHeader current="timesheets" />
      <main className="mx-auto w-full max-w-7xl p-6">
        <Suspense fallback={<p className="text-slate-500">Loading timesheets…</p>}>
          <TimesheetView searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function TimesheetView({ searchParams }: Pick<PageProps<"/timesheets">, "searchParams">) {
  // Per-person, per-request data: render at request time. (The Supabase client
  // reads the clock to check the sign-in session.)
  await connection();
  const params = await searchParams;
  const supabase = await createClient();
  const sheet = await loadTimesheet(supabase, {
    companyId: typeof params.company === "string" ? params.company : undefined,
    week: parseWeek(params.week),
  });

  if ("error" in sheet) {
    return <p className="text-slate-700">{sheet.error}</p>;
  }

  const { company, companies, weekStart, employees, canApprove, overtimeMode } = sheet;
  const options = canApprove ? await loadShiftOptions(supabase, company.id) : null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: company.time_zone }).format(new Date());
  const addDate = today >= weekStart && today < addDays(weekStart, 7) ? today : weekStart;
  const href = (companyId: string, week: string) => `/timesheets?company=${companyId}&week=${week}`;
  const totals = employees.reduce(
    (sum, e) => ({ regular: sum.regular + e.regularMinutes, overtime: sum.overtime + e.overtimeMinutes }),
    { regular: 0, overtime: 0 },
  );
  const allEntries = employees.flatMap((e) => e.entries);
  const counts = {
    open: allEntries.filter((e) => e.status === "open").length,
    submitted: allEntries.filter((e) => e.status === "submitted").length,
    approved: allEntries.filter((e) => e.status === "approved").length,
    flagged: allEntries.filter((e) => e.flags.length > 0 && e.status !== "approved" && e.status !== "exported").length,
  };

  return (
    <ShiftOptionsProvider options={options}>
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Timesheets</h1>
        <div className="flex gap-1">
          {companies.map((c) => (
            <Link
              key={c.id}
              href={href(c.id, weekStart)}
              className={`rounded-md px-3 py-1.5 text-sm font-bold ${
                c.id === company.id ? "text-white" : "bg-white text-slate-700 ring-1 ring-slate-300"
              }`}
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
          <Link href={`/timesheets?company=${company.id}`} className="text-slate-600 underline">
            This week
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        <Stat label="Regular" value={formatHoursMinutes(totals.regular)} />
        <Stat label="Overtime" value={formatHoursMinutes(totals.overtime)} tone={totals.overtime > 0 ? "amber" : undefined} />
        <Stat label="Still on the clock" value={String(counts.open)} />
        <Stat label="Waiting for approval" value={String(counts.submitted)} tone={counts.submitted > 0 ? "blue" : undefined} />
        <Stat label="Approved" value={String(counts.approved)} />
        <Stat label="Need a look" value={String(counts.flagged)} tone={counts.flagged > 0 ? "amber" : undefined} />
      </section>

      <p className="text-xs text-slate-500">
        Overtime: hours over 40 in the workweek ({company.time_zone.replace("America/", "")} time),{" "}
        {overtimeMode === "combined"
          ? "counting hours at both companies together."
          : "counted separately for each company."}
        {!canApprove && " You can view this company's time; only office staff and admins can approve it."}
      </p>

      {canApprove && (
        <div>
          <AddShiftForm companyId={company.id} timeZone={company.time_zone} defaultDate={addDate} />
        </div>
      )}

      {employees.length === 0 ? (
        <p className="rounded-lg bg-white p-6 text-slate-600 shadow-sm">No time this week.</p>
      ) : (
        employees.map((employee) => (
          <EmployeeCard key={employee.userId} sheet={sheet} employee={employee} />
        ))
      )}
    </div>
    </ShiftOptionsProvider>
  );
}

function EmployeeCard({ sheet, employee }: { sheet: Timesheet; employee: Timesheet["employees"][number] }) {
  const tz = sheet.company.time_zone;
  const finished = employee.entries.filter((e) => e.status === "submitted").map((e) => e.id);
  return (
    <section className="overflow-hidden rounded-lg bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-4 py-3">
        <h2 className="text-lg font-semibold">{employee.name}</h2>
        <span className="text-sm text-slate-600">
          Regular <b>{formatHoursMinutes(employee.regularMinutes)}</b>
        </span>
        <span className={`text-sm ${employee.overtimeMinutes > 0 ? "font-semibold text-amber-700" : "text-slate-600"}`}>
          Overtime <b>{formatHoursMinutes(employee.overtimeMinutes)}</b>
        </span>
        {sheet.overtimeMode === "combined" && employee.otherCompanyMinutes > 0 && (
          <span className="text-xs text-slate-500">
            + {formatHoursMinutes(employee.otherCompanyMinutes)} at the other company counted toward 40
          </span>
        )}
        {sheet.canApprove && finished.length > 0 && (
          <div className="ml-auto">
            <ApproveAllButton entryIds={finished} />
          </div>
        )}
      </div>
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-600">
          <tr>
            <th className="px-3 py-2 font-medium">Day</th>
            <th className="px-3 py-2 font-medium">In</th>
            <th className="px-3 py-2 font-medium">Out</th>
            <th className="px-3 py-2 font-medium">Break</th>
            <th className="px-3 py-2 font-medium">Hours</th>
            <th className="px-3 py-2 font-medium">Job · Task · Machine</th>
            <th className="px-3 py-2 font-medium">Check</th>
            <th className="px-3 py-2 font-medium">Status</th>
            {sheet.canApprove && <th className="px-3 py-2" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 align-top">
          {employee.entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} timeZone={tz} canApprove={sheet.canApprove} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function EntryRow({ entry, timeZone, canApprove }: { entry: TimesheetEntry; timeZone: string; canApprove: boolean }) {
  return (
    <tr>
      <td className="whitespace-nowrap px-3 py-2 font-medium">{formatDay(entry.workDate)}</td>
      <td className="whitespace-nowrap px-3 py-2">{formatClock(entry.clockIn, timeZone)}</td>
      <td className="whitespace-nowrap px-3 py-2">
        {entry.clockOut ? formatClock(entry.clockOut, timeZone) : <span className="text-green-700">on the clock</span>}
      </td>
      <td className="px-3 py-2">{entry.breakMinutes ? `${entry.breakMinutes}m` : "–"}</td>
      <td className="whitespace-nowrap px-3 py-2 font-mono">
        {entry.clockOut ? formatHoursMinutes(entry.workedMinutes) : "–"}
        {entry.overtimeMinutes > 0 && (
          <span className="block text-xs text-amber-700">{formatHoursMinutes(entry.overtimeMinutes)} OT</span>
        )}
      </td>
      <td className="px-3 py-2">
        <div>
          {entry.job?.number} {entry.job?.name}
        </div>
        <div className="text-xs text-slate-600">
          {entry.costCode ? `${entry.costCode.code} ${entry.costCode.name}` : "No task"}
          {entry.equipment && ` · ${entry.equipment}`}
        </div>
        {entry.punchedBy && <div className="text-xs text-slate-500">{entry.punchedBy}</div>}
        {entry.notes && <div className="text-xs italic text-slate-600">“{entry.notes}”</div>}
        {entry.reviewNote && <div className="text-xs text-amber-800">Office: {entry.reviewNote}</div>}
      </td>
      <td className="px-3 py-2">
        <div className="flex flex-col gap-1">
          {entry.flags.map((f) => (
            <span key={f.flag} className="w-fit rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
              {f.message}
            </span>
          ))}
        </div>
      </td>
      <td className="px-3 py-2">
        <StatusChip status={entry.status} />
      </td>
      {canApprove && (
        <td className="px-3 py-2">
          <EntryActions
            entryId={entry.id}
            status={entry.status}
            timeZone={timeZone}
            clockInLocal={utcToZonedTime(entry.clockIn, timeZone)}
            clockOutLocal={entry.clockOut ? utcToZonedTime(entry.clockOut, timeZone) : ""}
            breakMinutes={entry.breakMinutes}
            jobId={entry.job?.id ?? null}
            costCodeId={entry.costCode?.id ?? null}
            equipmentId={entry.equipmentId}
          />
        </td>
      )}
    </tr>
  );
}

const STATUS_STYLES: Record<string, string> = {
  open: "bg-green-100 text-green-800",
  submitted: "bg-blue-100 text-blue-800",
  approved: "bg-emerald-600 text-white",
  rejected: "bg-amber-200 text-amber-900",
  exported: "bg-slate-200 text-slate-700",
};
const STATUS_LABELS: Record<string, string> = {
  open: "On the clock",
  submitted: "Waiting",
  approved: "Approved",
  rejected: "Sent back",
  exported: "Exported",
};

function StatusChip({ status }: { status: string }) {
  return (
    <span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[status] ?? ""}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "amber" | "blue" }) {
  const color = tone === "amber" ? "text-amber-700" : tone === "blue" ? "text-blue-700" : "text-slate-900";
  return (
    <div className="rounded-lg bg-white px-4 py-3 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-xl font-bold ${color}`}>{value}</div>
    </div>
  );
}

/** "Tue 12/1" from "2026-12-01". */
function formatDay(isoDate: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "numeric", day: "numeric" }).format(
    new Date(`${isoDate}T12:00:00Z`),
  );
}

function formatClock(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
