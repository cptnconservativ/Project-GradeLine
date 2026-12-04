import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAccess } from "@/lib/access";
import { formatDay, loadJobSchedule, WORK_WEEK_CHOICES, workWeekLabel } from "@/lib/schedule";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../../../site-header";
import { saveBaseline } from "./actions";
import { Gantt, GanttLegend } from "./gantt";
import { ConfirmSubmit, ScheduleSettingsForm } from "./schedule-controls";
import { ActivitiesView, CalendarView, CrashView, PertView, Stat } from "./views";

/**
 * A job's schedule: Gantt chart, month calendar, the activity list (with
 * links, progress and baseline), crashing (office) and PERT.
 * ?view=gantt|calendar|activities|crash|pert, &month=YYYY-MM, &target=YYYY-MM-DD
 */
export default function SchedulePage(props: PageProps<"/jobs/[id]/schedule">) {
  return (
    <>
      <SiteHeader current="jobs" />
      <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 p-6">
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <Schedule params={props.params} searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}

const VIEWS = [
  { key: "gantt", label: "Gantt" },
  { key: "calendar", label: "Calendar" },
  { key: "activities", label: "Activities" },
  { key: "pert", label: "PERT" },
  { key: "crash", label: "Crash", office: true },
] as const;

type ViewKey = (typeof VIEWS)[number]["key"];

async function Schedule({ params, searchParams }: Pick<PageProps<"/jobs/[id]/schedule">, "params" | "searchParams">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const access = await getAccess(supabase);

  const { data: jobRow } = await supabase.from("jobs").select("company_id").eq("id", id).maybeSingle();
  if (!jobRow) return <p className="text-slate-700">This job doesn&apos;t exist, or you can&apos;t see it.</p>;
  const canSupervise = access?.canSupervise(jobRow.company_id) ?? false;
  const canManage = access?.canManage(jobRow.company_id) ?? false;

  const schedule = await loadJobSchedule(supabase, id, { canSeeCosts: canManage });
  if (!schedule) return <p className="text-slate-700">This job doesn&apos;t exist, or you can&apos;t see it.</p>;
  const { job } = schedule;

  const requested = typeof query.view === "string" ? query.view : "gantt";
  const view: ViewKey = VIEWS.some((v) => v.key === requested && (!("office" in v) || canManage)) ? (requested as ViewKey) : "gantt";
  const basePath = `/jobs/${job.id}/schedule`;
  const month =
    typeof query.month === "string" && /^\d{4}-\d{2}$/.test(query.month)
      ? query.month
      : (schedule.today >= (schedule.start ?? schedule.today) && schedule.today <= (schedule.finish ?? schedule.today)
          ? schedule.today
          : (schedule.start ?? schedule.today)
        ).slice(0, 7);
  const target = typeof query.target === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.target) ? query.target : null;

  const critical = schedule.activities.filter((a) => a.critical);
  const done = schedule.activities.filter((a) => a.status === "done").length;
  const lateBy = schedule.lateBy;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/jobs/${job.id}`} className="text-sm text-slate-600 underline">
            ‹ {job.number} {job.name}
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold">
            <span className="rounded px-2 py-0.5 text-sm font-bold text-white" style={{ backgroundColor: job.company.color }}>
              {job.company.short_name}
            </span>
            Schedule
          </h1>
          <p className="text-sm text-slate-600">
            {workWeekLabel(job.workDaysMask ?? job.companyWorkDaysMask)}
            {job.workDaysMask === null ? " (company default)" : ""} · {schedule.holidays.length} holidays · {schedule.lostDays.length} lost
            day{schedule.lostDays.length === 1 ? "" : "s"}
            {job.baselineSavedAt && ` · baseline saved ${formatDay(job.baselineSavedAt.slice(0, 10), true)}`}
          </p>
        </div>
        <Link href="/schedule" className="text-sm text-blue-700 underline">
          3-week look-ahead (all jobs) ›
        </Link>
      </div>

      {schedule.loopError && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{schedule.loopError} Dates below ignore the links until it&apos;s fixed.</p>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Finishes" value={formatDay(schedule.finish, true)} />
        <Stat
          label={job.finishBy ? `Required by ${formatDay(job.finishBy, true)}` : "Required finish"}
          value={
            lateBy === null ? "not set" : lateBy > 0 ? `${lateBy} work day${lateBy === 1 ? "" : "s"} late` : lateBy === 0 ? "On time" : `${-lateBy} days to spare`
          }
          tone={lateBy === null ? undefined : lateBy > 0 ? "bad" : lateBy === 0 ? "warn" : "good"}
        />
        <Stat label="Critical activities" value={`${critical.length} of ${schedule.activities.length}`} />
        <Stat label="Done" value={`${done} of ${schedule.activities.length}`} />
      </div>

      <nav className="flex flex-wrap gap-1 border-b border-slate-200">
        {VIEWS.filter((v) => !("office" in v) || canManage).map((v) => (
          <Link
            key={v.key}
            href={`${basePath}?view=${v.key}`}
            className={`rounded-t-md px-4 py-2 text-sm font-medium ${view === v.key ? "border border-b-white border-slate-200 bg-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      <section className="overflow-hidden rounded-lg bg-white shadow-sm">
        {view === "gantt" && (
          <>
            <Gantt schedule={schedule} />
            <GanttLegend />
          </>
        )}
        {view === "calendar" && <CalendarView schedule={schedule} month={month} basePath={basePath} canSupervise={canSupervise} />}
        {view === "activities" && <ActivitiesView schedule={schedule} canSupervise={canSupervise} canManage={canManage} />}
        {view === "pert" && <PertView schedule={schedule} />}
        {view === "crash" && canManage && <CrashView schedule={schedule} target={target} basePath={basePath} />}
      </section>

      {canManage && (
        <details className="rounded-lg bg-white p-4 shadow-sm">
          <summary className="cursor-pointer font-semibold">Schedule settings and baseline (office)</summary>
          <div className="mt-3 flex flex-col gap-4">
            <ScheduleSettingsForm
              jobId={job.id}
              workDays={job.workDaysMask}
              companyLabel={workWeekLabel(job.companyWorkDaysMask)}
              scheduleStart={job.scheduleStart}
              finishBy={job.finishBy}
              choices={WORK_WEEK_CHOICES}
            />
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <form action={saveBaseline}>
                <input type="hidden" name="jobId" value={job.id} />
                <ConfirmSubmit
                  message={job.baselineSavedAt ? "Replace the saved baseline with today's schedule?" : "Save today's schedule as the baseline?"}
                  className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white"
                >
                  {job.baselineSavedAt ? "Re-save baseline" : "Save baseline"}
                </ConfirmSubmit>
              </form>
              {job.baselineSavedAt && (
                <form action={saveBaseline}>
                  <input type="hidden" name="jobId" value={job.id} />
                  <input type="hidden" name="clear" value="1" />
                  <ConfirmSubmit message="Clear the baseline?" className="text-sm text-slate-600 underline">
                    Clear baseline
                  </ConfirmSubmit>
                </form>
              )}
              <span className="text-xs text-slate-500">
                The baseline is the plan you agreed to. The Gantt shows it as a gray line under each bar, and Activities shows how many days
                each one has slipped.
              </span>
            </div>
          </div>
        </details>
      )}
    </>
  );
}
