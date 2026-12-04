import {
  addDays,
  crashSchedule,
  finishAtProbability,
  finishProbability,
  pertAnalysis,
  pertEstimate,
  weekdayOf,
  type ThreePointEstimate,
} from "@gradeline/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatDay, formatMoney, type JobSchedule } from "@/lib/schedule";
import { applyCrash, deleteActivity, moveActivity, removeLostDay } from "./actions";
import { ActivityForm, ConfirmSubmit, CrashDataForm, LostDayForm, ProgressSelect } from "./schedule-controls";

/** The job schedule screens other than the Gantt chart. */

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

// ---------------------------------------------------------------------------
// Calendar (month view)
// ---------------------------------------------------------------------------

export function CalendarView({
  schedule,
  month,
  basePath,
  canSupervise,
}: {
  schedule: JobSchedule;
  month: string;
  basePath: string;
  canSupervise: boolean;
}) {
  const { calendar, activities, job } = schedule;
  const first = `${month}-01`;
  const gridStart = addDays(first, -weekdayOf(first));
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const prev = addDays(first, -1).slice(0, 7);
  const next = addDays(first, 32).slice(0, 7);
  const holidays = new Map(schedule.holidays.map((h) => [h.day, h.name]));
  const lost = new Map(schedule.lostDays.map((d) => [d.day, d]));

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <Link href={`${basePath}?view=calendar&month=${prev}`} className="rounded border border-slate-300 px-3 py-1 text-sm">
          ‹ {MONTH.format(new Date(`${prev}-15T12:00:00Z`)).split(" ")[0]}
        </Link>
        <h3 className="text-lg font-semibold">{MONTH.format(new Date(`${first}T12:00:00Z`))}</h3>
        <Link href={`${basePath}?view=calendar&month=${next}`} className="rounded border border-slate-300 px-3 py-1 text-sm">
          {MONTH.format(new Date(`${next}-15T12:00:00Z`)).split(" ")[0]} ›
        </Link>
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded border border-slate-200 text-xs">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="border-b border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-600">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const inMonth = d.startsWith(month);
          const work = calendar.isWorkDay(d);
          const items = work ? activities.filter((a) => a.start <= d && d <= a.finish && (a.duration > 0 || a.start === d)) : [];
          const lostDay = lost.get(d);
          return (
            <div
              key={d}
              className={`min-h-28 border-b border-r border-slate-100 p-1 ${!inMonth ? "bg-slate-50/60 text-slate-400" : ""} ${
                lostDay ? "bg-blue-50" : holidays.has(d) ? "bg-amber-50" : !work ? "bg-slate-50" : ""
              } ${d === schedule.today ? "ring-2 ring-inset ring-red-400" : ""}`}
            >
              <div className="flex justify-between">
                <span className={`font-semibold ${d === schedule.today ? "text-red-600" : ""}`}>{Number(d.slice(8))}</span>
                {d === job.finishBy && <span className="rounded bg-violet-100 px-1 text-[10px] text-violet-800">Due</span>}
              </div>
              {lostDay && <div className="text-[11px] text-blue-800">Lost day: {lostDay.reason}</div>}
              {holidays.has(d) && <div className="text-[11px] text-amber-800">{holidays.get(d)}</div>}
              <ul className="mt-0.5 flex flex-col gap-0.5">
                {items.slice(0, 5).map((a) => (
                  <li
                    key={a.id}
                    title={`${a.row}. ${a.title} (${formatDay(a.start)} – ${formatDay(a.finish)})`}
                    className={`truncate rounded px-1 py-0.5 text-[11px] ${
                      a.status === "done"
                        ? "bg-slate-200 text-slate-600"
                        : a.duration === 0
                          ? "bg-slate-800 text-white"
                          : a.critical
                            ? "bg-red-100 text-red-900"
                            : "bg-blue-100 text-blue-900"
                    }`}
                  >
                    {a.duration === 0 ? "◆ " : ""}
                    {a.title}
                  </li>
                ))}
                {items.length > 5 && <li className="text-[11px] text-slate-500">+{items.length - 5} more</li>}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        Red = critical path, blue = has float, gray = done, ◆ = milestone. Shaded days aren&apos;t work days on this job.
      </p>

      <LostDays schedule={schedule} canSupervise={canSupervise} />
    </div>
  );
}

function LostDays({ schedule, canSupervise }: { schedule: JobSchedule; canSupervise: boolean }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-slate-200 p-3">
      <h4 className="font-semibold">Rain and lost days ({schedule.lostDays.length})</h4>
      <p className="text-xs text-slate-500">
        Log a day the crew couldn&apos;t work. Unfinished work moves out automatically.
      </p>
      {schedule.lostDays.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {schedule.lostDays.map((d) => (
            <li key={d.id} className="flex items-center gap-2 rounded bg-blue-50 px-2 py-1">
              {formatDay(d.day, true)}: {d.reason}
              {canSupervise && (
                <form action={removeLostDay}>
                  <input type="hidden" name="lostDayId" value={d.id} />
                  <button className="text-xs text-slate-500 underline" aria-label={`Remove lost day ${d.day}`}>
                    remove
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {canSupervise && <LostDayForm jobId={schedule.job.id} companyId={schedule.job.companyId} today={schedule.today} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Activities (the editable list)
// ---------------------------------------------------------------------------

export function ActivitiesView({
  schedule,
  canSupervise,
  canManage,
}: {
  schedule: JobSchedule;
  canSupervise: boolean;
  canManage: boolean;
}) {
  const { activities, job } = schedule;
  const hasBaseline = activities.some((a) => a.baselineFinish);
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-2 py-2 font-medium">#</th>
              <th className="px-2 py-2 font-medium">Activity</th>
              <th className="px-2 py-2 font-medium">Days</th>
              <th className="px-2 py-2 font-medium" title="Predecessors">Waits for</th>
              <th className="px-2 py-2 font-medium">Start</th>
              <th className="px-2 py-2 font-medium">Finish</th>
              <th className="px-2 py-2 font-medium" title="Total float: work days it can slip without moving the job finish">Float</th>
              <th className="px-2 py-2 font-medium" title="Free float: work days it can slip without moving the next activity">Free</th>
              {hasBaseline && <th className="px-2 py-2 font-medium">vs baseline</th>}
              <th className="px-2 py-2 font-medium">Done</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {activities.map((a, i) => (
              <tr key={a.id} className={a.critical ? "bg-red-50/40" : ""}>
                <td className="px-2 py-1.5 text-slate-500">{a.row}</td>
                <td className="px-2 py-1.5">
                  <div className={a.critical ? "font-semibold text-red-800" : "font-medium"}>
                    {a.duration === 0 && "◆ "}
                    {a.title}
                  </div>
                  <div className="text-xs text-slate-500">
                    {[a.phase, a.assignedTo, a.notBefore && `not before ${formatDay(a.notBefore)}`, a.optimistic !== null && `PERT ${a.optimistic}–${a.pessimistic}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  {canSupervise && (
                    <div className="mt-1">
                      <ActivityForm
                        jobId={job.id}
                        companyId={job.companyId}
                        label="Edit"
                        rows={activities.length}
                        values={{
                          id: a.id,
                          title: a.title,
                          phase: a.phase,
                          assignedTo: a.assignedTo,
                          duration: a.duration,
                          predecessorText: a.predecessorText,
                          notBefore: a.notBefore,
                          optimistic: a.optimistic,
                          pessimistic: a.pessimistic,
                          percent: a.percent,
                          actualStart: a.actualStart,
                          actualFinish: a.actualFinish,
                          notes: a.notes,
                        }}
                      />
                    </div>
                  )}
                </td>
                <td className="px-2 py-1.5 font-mono">{a.duration}</td>
                <td className="px-2 py-1.5 font-mono text-xs">{a.predecessorText || "–"}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{formatDay(a.start)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{formatDay(a.finish)}</td>
                <td className={`px-2 py-1.5 font-mono ${a.totalFloat < 0 ? "font-bold text-red-700" : ""}`}>
                  {a.status === "done" ? "–" : Math.round(a.totalFloat)}
                </td>
                <td className="px-2 py-1.5 font-mono">{a.status === "done" ? "–" : Math.round(a.freeFloat)}</td>
                {hasBaseline && (
                  <td className={`px-2 py-1.5 font-mono text-xs ${a.varianceDays && a.varianceDays > 0 ? "font-bold text-red-700" : "text-slate-600"}`}>
                    {a.varianceDays === null ? "new" : a.varianceDays === 0 ? "on time" : a.varianceDays > 0 ? `${a.varianceDays}d late` : `${-a.varianceDays}d early`}
                  </td>
                )}
                <td className="px-2 py-1.5">
                  {canSupervise ? <ProgressSelect itemId={a.id} percent={a.percent} /> : `${a.percent}%`}
                </td>
                <td className="px-2 py-1.5">
                  {canSupervise && (
                    <div className="flex items-center gap-1">
                      <form action={moveActivity}>
                        <input type="hidden" name="jobId" value={job.id} />
                        <input type="hidden" name="itemId" value={a.id} />
                        <input type="hidden" name="direction" value="up" />
                        <button disabled={i === 0} className="px-1 text-slate-500 disabled:opacity-30" aria-label={`Move ${a.title} up`}>
                          ↑
                        </button>
                      </form>
                      <form action={moveActivity}>
                        <input type="hidden" name="jobId" value={job.id} />
                        <input type="hidden" name="itemId" value={a.id} />
                        <input type="hidden" name="direction" value="down" />
                        <button disabled={i === activities.length - 1} className="px-1 text-slate-500 disabled:opacity-30" aria-label={`Move ${a.title} down`}>
                          ↓
                        </button>
                      </form>
                      {canManage && (
                        <form action={deleteActivity}>
                          <input type="hidden" name="itemId" value={a.id} />
                          <ConfirmSubmit message={`Delete "${a.title}" and its links?`} className="px-1 text-xs text-red-700 underline">
                            Delete
                          </ConfirmSubmit>
                        </form>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canSupervise && (
        <div className="px-4 pb-4">
          <ActivityForm jobId={job.id} companyId={job.companyId} label="+ Add activity" rows={activities.length} />
        </div>
      )}
      <p className="px-4 pb-4 text-xs text-slate-500">
        Moving rows with ↑ ↓ changes their numbers only, not the dates. Dates come from durations, &quot;waits for&quot; links, &quot;not
        before&quot; dates, progress and today&apos;s date.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Crash (office only)
// ---------------------------------------------------------------------------

export function CrashView({ schedule, target, basePath }: { schedule: JobSchedule; target: string | null; basePath: string }) {
  const { activities, calendar, job } = schedule;
  const nameOf = new Map(activities.map((a) => [a.id, `${a.row}. ${a.title}`]));
  const options = activities
    .filter((a) => a.crash)
    .map((a) => ({ id: a.id, crashDuration: a.crash!.crashDays, costPerDay: a.crash!.costPerDay }));
  const targetDate = target ?? job.finishBy;
  const result =
    targetDate && schedule.finish
      ? crashSchedule(schedule.inputs, options, calendar.indexOnOrBefore(targetDate) + 1, {
          projectStart: schedule.projectStart,
          dataDate: schedule.dataDate,
        })
      : null;
  const finishDate = (ef: number) => calendar.date(Math.max(0, Math.ceil(ef) - 1));

  return (
    <div className="flex flex-col gap-4">
      <div className="px-4 pt-4 text-sm text-slate-700">
        <p>
          <b>Crashing</b> means paying extra (overtime, a second crew, more equipment) to finish an activity sooner. Only activities on the
          critical path move the finish, and when two paths are critical both have to be shortened. For each day saved, GradeLine picks
          the cheapest way to shorten every critical path. Nothing changes until you press <b>Apply</b>.
        </p>
      </div>

      <Section title="1. What each activity could be shortened to">
        <CrashDataForm
          companyId={job.companyId}
          rows={activities.map((a) => ({
            id: a.id,
            row: a.row,
            title: a.title,
            duration: a.duration,
            critical: a.critical,
            crashDays: a.crash?.crashDays ?? null,
            costPerDay: a.crash?.costPerDay ?? null,
            started: a.status !== "not_started",
          }))}
        />
      </Section>

      <Section title="2. Finish by">
        <form method="get" action={basePath} className="flex flex-wrap items-end gap-3 p-4 text-sm">
          <input type="hidden" name="view" value="crash" />
          <label className="flex flex-col text-xs">
            Target finish date
            <input type="date" name="target" defaultValue={targetDate ?? ""} required className="mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm" />
          </label>
          <button className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white">Work it out</button>
          <span className="text-xs text-slate-500">
            Now finishing {formatDay(schedule.finish, true)}
            {job.finishBy && `; required ${formatDay(job.finishBy, true)}`}.
          </span>
        </form>
        {result && (
          <div className="flex flex-col gap-3 px-4 pb-4 text-sm">
            {result.steps.length === 0 ? (
              <p className={result.reachedTarget ? "text-green-800" : "text-amber-800"}>
                {result.reachedTarget ? "The job already finishes by that date. No crashing needed." : `Can't shorten the job at all. ${result.stopReason ?? ""}`}
              </p>
            ) : (
              <>
                <p className={result.reachedTarget ? "font-semibold text-green-800" : "font-semibold text-amber-800"}>
                  {result.reachedTarget
                    ? `Finishes ${formatDay(finishDate(result.finish), true)} (${result.startFinish - result.finish} work days sooner) for ${formatMoney(result.totalCost)} extra.`
                    : `Can only get to ${formatDay(finishDate(result.finish), true)} (${result.startFinish - result.finish} days sooner, ${formatMoney(result.totalCost)}). ${result.stopReason ?? ""}`}
                </p>
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Day saved</th>
                      <th className="px-3 py-2 font-medium">New finish</th>
                      <th className="px-3 py-2 font-medium">Shorten by one day</th>
                      <th className="px-3 py-2 font-medium">Cost</th>
                      <th className="px-3 py-2 font-medium">Running total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.steps.map((s, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5">{i + 1}</td>
                        <td className="px-3 py-1.5">{formatDay(finishDate(s.finish), true)}</td>
                        <td className="px-3 py-1.5">{s.shortened.map((id) => nameOf.get(id)).join(" + ")}</td>
                        <td className="px-3 py-1.5 font-mono">{formatMoney(s.cost)}</td>
                        <td className="px-3 py-1.5 font-mono">{formatMoney(s.totalCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-slate-500">
                  New durations:{" "}
                  {activities
                    .filter((a) => result.durations.get(a.id) !== a.duration)
                    .map((a) => `${a.row}. ${a.title} ${a.duration} → ${result.durations.get(a.id)} days`)
                    .join("; ")}
                </p>
                <form action={applyCrash}>
                  <input type="hidden" name="jobId" value={job.id} />
                  <input type="hidden" name="target" value={targetDate ?? ""} />
                  <ConfirmSubmit
                    message="Change these activities to the shortened durations? (Save a baseline first if you want to keep the original plan to compare against.)"
                    className="rounded-md bg-red-700 px-3 py-1.5 font-semibold text-white"
                  >
                    Apply: shorten these activities
                  </ConfirmSubmit>
                </form>
              </>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PERT
// ---------------------------------------------------------------------------

export function PertView({ schedule }: { schedule: JobSchedule }) {
  const { activities, calendar, job } = schedule;
  const estimates = new Map<string, ThreePointEstimate>();
  for (const a of activities) {
    if (a.optimistic !== null && a.pessimistic !== null && a.status === "not_started") {
      estimates.set(a.id, { optimistic: a.optimistic, likely: a.duration, pessimistic: a.pessimistic });
    }
  }
  if (activities.length === 0) return <p className="p-4 text-sm text-slate-600">No activities yet.</p>;
  const pert = pertAnalysis(schedule.inputs, estimates, { projectStart: schedule.projectStart, dataDate: schedule.dataDate });
  const dateOf = (ef: number) => calendar.date(Math.max(0, Math.ceil(ef - 1e-9) - 1));
  const chanceBy = job.finishBy ? finishProbability(pert, calendar.indexOnOrBefore(job.finishBy) + 1) : null;
  const pct = (p: number) => `${Math.round(p * 100)}%`;
  const nameOf = new Map(activities.map((a) => [a.id, a]));

  return (
    <div className="flex flex-col gap-4 p-4 text-sm">
      <p className="text-slate-700">
        <b>PERT</b> uses a best case, likely and worst case for each activity (Edit an activity to enter them; the likely is its planned
        duration). Expected = (best + 4 × likely + worst) ÷ 6. The spread along the critical path gives the chance of finishing by a date.
        {estimates.size === 0 && " No activities have a best/worst case yet."}
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Expected finish" value={formatDay(dateOf(pert.expectedFinish), true)} />
        <Stat label="Give or take (1 std. dev.)" value={`${pert.stdDev.toFixed(1)} work days`} />
        <Stat
          label={job.finishBy ? `Chance of finishing by ${formatDay(job.finishBy)}` : "Required finish"}
          value={chanceBy === null ? "not set" : pct(chanceBy)}
          tone={chanceBy === null ? undefined : chanceBy >= 0.8 ? "good" : chanceBy >= 0.5 ? "warn" : "bad"}
        />
        <Stat label="Planned finish (likely durations)" value={formatDay(schedule.finish, true)} />
      </div>
      <table className="w-full max-w-xl text-left">
        <thead className="bg-slate-50 text-xs text-slate-600">
          <tr>
            <th className="px-3 py-2 font-medium">Confidence</th>
            <th className="px-3 py-2 font-medium">Finish on or before</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {[0.5, 0.8, 0.9, 0.95].map((p) => (
            <tr key={p}>
              <td className="px-3 py-1.5">{pct(p)}</td>
              <td className="px-3 py-1.5">{formatDay(dateOf(finishAtProbability(pert, p)), true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Section title="Activities with a range">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">Activity</th>
              <th className="px-3 py-2 font-medium">Best</th>
              <th className="px-3 py-2 font-medium">Likely</th>
              <th className="px-3 py-2 font-medium">Worst</th>
              <th className="px-3 py-2 font-medium">Expected</th>
              <th className="px-3 py-2 font-medium">On the PERT critical path</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {activities
              .filter((a) => estimates.has(a.id))
              .map((a) => {
                const e = estimates.get(a.id)!;
                return (
                  <tr key={a.id}>
                    <td className="px-3 py-1.5">{a.row}</td>
                    <td className="px-3 py-1.5">{a.title}</td>
                    <td className="px-3 py-1.5 font-mono">{e.optimistic}</td>
                    <td className="px-3 py-1.5 font-mono">{e.likely}</td>
                    <td className="px-3 py-1.5 font-mono">{e.pessimistic}</td>
                    <td className="px-3 py-1.5 font-mono">{pertEstimate(e).mean.toFixed(1)}</td>
                    <td className="px-3 py-1.5">{pert.path.includes(a.id) ? "Yes" : ""}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </Section>
      <p className="text-xs text-slate-500">
        Critical path used: {pert.path.map((id) => nameOf.get(id)?.row).join(" → ") || "–"}. Started and finished activities count as
        known. PERT runs a little optimistic when several paths are nearly critical, so treat the 80–90% dates as the realistic ones.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200">
      <h3 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "good" | "warn" | "bad" }) {
  const color = tone === "good" ? "text-green-800" : tone === "warn" ? "text-amber-700" : tone === "bad" ? "text-red-700" : "text-slate-900";
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-lg font-bold ${color}`}>{value}</div>
    </div>
  );
}
