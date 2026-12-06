import { FEET_PER_METER, formatHoursMinutes, formatLocation, workedMinutes } from "@gradeline/core";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { getAccess } from "@/lib/access";
import { FILE_CATEGORIES, formatBytes } from "@/lib/job-files";
import { jobTypeLabel } from "@/lib/jobs";
import { loadJobSchedule } from "@/lib/schedule";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../../site-header";
import { deleteJobFile } from "../actions";
import { DailyLogs } from "./daily-logs";
import { FileUploader } from "./job-controls";

/**
 * One job: details, daily logs, plans and documents, schedule, and labor hours by cost
 * code (GradeLine time plus imported Buildertrend history) for job costing.
 */
export default function JobPage(props: PageProps<"/jobs/[id]">) {
  return (
    <>
      <SiteHeader current="jobs" />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <Link href="/jobs" className="text-sm text-slate-600 underline">
          ‹ All jobs
        </Link>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <Job params={props.params} />
        </Suspense>
      </main>
    </>
  );
}

interface JobRow {
  id: string;
  company_id: string;
  number: string | null;
  name: string;
  status: string;
  job_type: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  notes: string | null;
  qb_customer_job: string | null;
  customers: { name: string } | null;
  companies: { name: string; short_name: string; color: string; time_zone: string } | null;
}

interface FileRow {
  id: string;
  category: string;
  file_name: string;
  size_bytes: number | null;
  description: string | null;
  created_at: string;
  profiles: { full_name: string } | null;
}


async function Job({ params }: Pick<PageProps<"/jobs/[id]">, "params">) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const { data } = await supabase
    .from("jobs")
    .select(
      "id, company_id, number, name, status, job_type, address, latitude, longitude, geofence_radius_m, notes, qb_customer_job, customers(name), companies(name, short_name, color, time_zone)",
    )
    .eq("id", id)
    .maybeSingle();
  const job = data as unknown as JobRow | null;
  if (!job) return <p className="text-slate-700">This job doesn&apos;t exist, or you can&apos;t see it.</p>;

  const access = await getAccess(supabase);
  const canSupervise = access?.canSupervise(job.company_id) ?? false;
  const canManage = access?.canManage(job.company_id) ?? false;

  const [filesResult, schedule, timeResult, importedResult] = await Promise.all([
    supabase
      .from("job_files")
      .select("id, category, file_name, size_bytes, description, created_at, profiles(full_name)")
      .eq("job_id", id)
      .order("created_at", { ascending: false }),
    loadJobSchedule(supabase, id, { canSeeCosts: false }),
    supabase
      .from("time_entries")
      .select("clock_in, clock_out, break_minutes, cost_codes(code, name)")
      .eq("job_id", id)
      .not("clock_out", "is", null),
    // Only office staff can read imported Buildertrend time; others get none.
    supabase.from("imported_time_entries").select("total_minutes, cost_code_name, cost_codes(code, name)").eq("job_id", id),
  ]);
  const files = (filesResult.data ?? []) as unknown as FileRow[];

  // Labor hours by cost code from both sources.
  const hours = new Map<string, { gradeline: number; buildertrend: number }>();
  const add = (code: string, source: "gradeline" | "buildertrend", minutes: number) => {
    const h = hours.get(code) ?? { gradeline: 0, buildertrend: 0 };
    h[source] += minutes;
    hours.set(code, h);
  };
  for (const t of (timeResult.data ?? []) as unknown as {
    clock_in: string;
    clock_out: string;
    break_minutes: number;
    cost_codes: { code: string; name: string } | null;
  }[]) {
    add(t.cost_codes ? `${t.cost_codes.code} ${t.cost_codes.name}` : "No cost code", "gradeline", workedMinutes(t.clock_in, t.clock_out, t.break_minutes));
  }
  for (const t of (importedResult.data ?? []) as unknown as {
    total_minutes: number;
    cost_code_name: string | null;
    cost_codes: { code: string; name: string } | null;
  }[]) {
    add(t.cost_codes ? `${t.cost_codes.code} ${t.cost_codes.name}` : t.cost_code_name ?? "No cost code", "buildertrend", t.total_minutes);
  }
  const hourRows = [...hours.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const totals = hourRows.reduce(
    (s, [, h]) => ({ gradeline: s.gradeline + h.gradeline, buildertrend: s.buildertrend + h.buildertrend }),
    { gradeline: 0, buildertrend: 0 },
  );

  const mapUrl =
    job.latitude !== null && job.longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${job.latitude},${job.longitude}`
      : job.address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`
        : null;

  return (
    <>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <span className="rounded px-2 py-0.5 text-sm font-bold text-white" style={{ backgroundColor: job.companies?.color }}>
            {job.companies?.short_name}
          </span>
          {job.number} {job.name}
          {canManage && (
            <Link href={`/jobs/${job.id}/edit`} className="ml-auto rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold">
              Edit job
            </Link>
          )}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          <span className="capitalize">{job.status.replace("_", " ")}</span>
          {job.customers && ` · ${job.customers.name}`}
          {job.address && (
            <>
              {" · "}
              {mapUrl ? (
                <a href={mapUrl} target="_blank" rel="noreferrer" className="underline">
                  {job.address}
                </a>
              ) : (
                job.address
              )}
            </>
          )}
        </p>
        {job.qb_customer_job && <p className="text-xs text-slate-500">QuickBooks: {job.qb_customer_job}</p>}
        <p className="text-xs text-slate-500">
          {job.job_type && `${jobTypeLabel(job.job_type)} · `}
          {job.latitude !== null && job.longitude !== null ? (
            `Job site: ${formatLocation({ latitude: Number(job.latitude), longitude: Number(job.longitude) })}, within ${Math.round((job.geofence_radius_m * FEET_PER_METER) / 10) * 10} ft`
          ) : (
            <span className="font-medium text-amber-800">No map location yet: clock-ins at this job can&apos;t be checked{canManage ? " (Edit job to add it)" : ""}</span>
          )}
        </p>
      </div>

      <Card title="Daily logs">
        <Suspense fallback={<p className="p-4 text-sm text-slate-500">Loading daily logs…</p>}>
          <DailyLogs supabase={supabase} jobId={job.id} timeZone={job.companies?.time_zone ?? "America/Chicago"} />
        </Suspense>
      </Card>

      <Card title={`Plans and documents (${files.length})`}>
        <div className="flex flex-col gap-4 p-4">
          {canSupervise && <FileUploader companyId={job.company_id} jobId={job.id} />}
          {files.length === 0 ? (
            <p className="text-sm text-slate-600">No files yet.</p>
          ) : (
            FILE_CATEGORIES.map((category) => {
              const inCategory = files.filter((f) => f.category === category.value);
              if (inCategory.length === 0) return null;
              return (
                <div key={category.value}>
                  <h3 className="mb-1 text-sm font-semibold">
                    {category.label} ({inCategory.length})
                  </h3>
                  <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                    {inCategory.map((f) => (
                      <li key={f.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                        <a href={`/jobs/${job.id}/files/${f.id}`} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">
                          {f.file_name}
                        </a>
                        <span className="text-xs text-slate-500">
                          {formatBytes(f.size_bytes)} · {formatDate(f.created_at.slice(0, 10))}
                          {f.profiles && ` · ${f.profiles.full_name}`}
                        </span>
                        <span className="ml-auto flex gap-2">
                          <a href={`/jobs/${job.id}/files/${f.id}?download=1`} className="text-xs text-slate-600 underline">
                            Download
                          </a>
                          {canManage && (
                            <form action={deleteJobFile}>
                              <input type="hidden" name="fileId" value={f.id} />
                              <button className="text-xs text-red-700 underline">Delete</button>
                            </form>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </div>
      </Card>

      <Card
        title={
          <span className="flex items-center justify-between">
            <span>Schedule ({schedule?.activities.length ?? 0})</span>
            <Link href={`/jobs/${job.id}/schedule`} className="text-sm font-medium text-blue-700 underline">
              Open schedule: Gantt, calendar, critical path ›
            </Link>
          </span>
        }
      >
        <div className="flex flex-col gap-3 p-4 text-sm">
          {!schedule || schedule.activities.length === 0 ? (
            <p className="text-slate-600">
              Nothing scheduled yet. Open the schedule to add activities, or import a Buildertrend schedule.
            </p>
          ) : (
            <>
              <p>
                Finishes <b>{formatDate(schedule.finish!)}</b>
                {schedule.lateBy !== null &&
                  (schedule.lateBy > 0 ? (
                    <span className="font-semibold text-red-700"> · {schedule.lateBy} work days late</span>
                  ) : (
                    <span className="text-green-800"> · on track for the required finish</span>
                  ))}
              </p>
              <table className="w-full text-left">
                <thead className="text-xs text-slate-600">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Coming up</th>
                    <th className="py-1 pr-3 font-medium">Dates</th>
                    <th className="py-1 pr-3 font-medium">Crew / sub</th>
                    <th className="py-1 pr-3 font-medium">Done</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schedule.activities
                    .filter((a) => a.status !== "done")
                    .sort((x, y) => x.start.localeCompare(y.start))
                    .slice(0, 6)
                    .map((a) => (
                      <tr key={a.id}>
                        <td className={`py-1.5 pr-3 ${a.critical ? "font-semibold text-red-800" : ""}`}>
                          {a.title}
                          {a.critical && <span className="ml-2 text-xs font-normal text-red-700">critical</span>}
                        </td>
                        <td className="whitespace-nowrap py-1.5 pr-3">
                          {formatDate(a.start)}
                          {a.finish !== a.start && ` – ${formatDate(a.finish)}`}
                        </td>
                        <td className="py-1.5 pr-3 text-slate-600">{a.assignedTo}</td>
                        <td className="py-1.5 pr-3">{a.percent}%</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      </Card>

      <Card title="Labor hours by cost code">
        {hourRows.length === 0 ? (
          <p className="p-4 text-sm text-slate-600">No hours on this job yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2 font-medium">Cost code</th>
                <th className="px-4 py-2 font-medium">GradeLine</th>
                {canManage && <th className="px-4 py-2 font-medium">Buildertrend (imported)</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {hourRows.map(([code, h]) => (
                <tr key={code}>
                  <td className="px-4 py-2">{code}</td>
                  <td className="px-4 py-2 font-mono">{formatHoursMinutes(h.gradeline)}</td>
                  {canManage && <td className="px-4 py-2 font-mono">{formatHoursMinutes(h.buildertrend)}</td>}
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="px-4 py-2">Total</td>
                <td className="px-4 py-2 font-mono">{formatHoursMinutes(totals.gradeline)}</td>
                {canManage && <td className="px-4 py-2 font-mono">{formatHoursMinutes(totals.buildertrend)}</td>}
              </tr>
            </tbody>
          </table>
        )}
        <p className="px-4 pb-3 text-xs text-slate-500">
          Hours only for now. Labor cost (hours × rate) comes with job costing in Phase 2, once pay rates are stored securely.
        </p>
      </Card>
    </>
  );
}

function Card({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg bg-white shadow-sm">
      <h2 className="border-b border-slate-100 px-4 py-3 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "numeric", day: "numeric" }).format(
    new Date(`${iso}T12:00:00Z`),
  );
}
