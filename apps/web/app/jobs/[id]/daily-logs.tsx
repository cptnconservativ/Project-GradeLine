import { addDays, localDate } from "@gradeline/core";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Daily logs for one job, newest first: who wrote it, who was on the crew,
 * weather, notes, the optional items and photos. Written on the phone.
 */

const SHOW_DAYS = 60;

interface LogRow {
  id: string;
  log_date: string;
  notes: string;
  delays: string | null;
  visitors: string | null;
  deliveries: string | null;
  safety_incidents: string | null;
  weather_summary: string | null;
  weather_error: string | null;
  submitted_at: string | null;
  updated_at: string;
  author: { profiles: { full_name: string } | null } | null;
  daily_log_people: { employments: { profiles: { full_name: string } | null } | null }[];
  daily_log_photos: { id: string; storage_path: string; created_at: string }[];
}

export async function DailyLogs({
  supabase,
  jobId,
  timeZone,
}: {
  supabase: SupabaseClient;
  jobId: string;
  timeZone: string;
}) {
  const since = firstDayShown(timeZone);
  const { data, error } = await supabase
    .from("daily_logs")
    .select(
      "id, log_date, notes, delays, visitors, deliveries, safety_incidents, weather_summary, weather_error, submitted_at, updated_at, " +
        "author:employments!daily_logs_author_employment_id_company_id_fkey(profiles(full_name)), " +
        "daily_log_people(employments(profiles(full_name))), daily_log_photos(id, storage_path, created_at)",
    )
    .eq("job_id", jobId)
    .gte("log_date", since)
    .order("log_date", { ascending: false })
    .order("submitted_at", { ascending: true });
  if (error) return <p className="p-4 text-sm text-red-700">Couldn&apos;t load daily logs: {error.message}</p>;
  const logs = (data ?? []) as unknown as LogRow[];
  if (logs.length === 0) {
    return (
      <p className="p-4 text-sm text-slate-600">
        No daily logs in the last {SHOW_DAYS} days. Crews write them on the phone (Daily log on the home screen).
      </p>
    );
  }

  // Short-lived links for the photos (the bucket is private).
  const paths = logs.flatMap((l) => l.daily_log_photos.map((p) => p.storage_path));
  const { data: signed } = paths.length
    ? await supabase.storage.from("daily-log-photos").createSignedUrls(paths, 60 * 60)
    : { data: [] };
  const urlFor = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <ul className="divide-y divide-slate-100">
      {logs.map((log) => {
        const crew = log.daily_log_people
          .map((p) => p.employments?.profiles?.full_name)
          .filter((n): n is string => Boolean(n))
          .sort();
        const photos = [...log.daily_log_photos].sort((a, b) => a.created_at.localeCompare(b.created_at));
        const extras = [
          ["Delays", log.delays],
          ["Visitors", log.visitors],
          ["Deliveries", log.deliveries],
          ["Safety incidents", log.safety_incidents],
        ].filter(([, v]) => v) as [string, string][];
        return (
          <li key={log.id} className="flex flex-col gap-2 p-4 text-sm" data-testid="daily-log">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-semibold">{formatLogDate(log.log_date)}</span>
              <span className="text-slate-600">by {log.author?.profiles?.full_name ?? "a coworker"}</span>
              {log.submitted_at ? (
                <span className="text-xs text-slate-500">
                  sent {new Date(log.submitted_at).toLocaleString("en-US", { timeZone, month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </span>
              ) : (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">Not sent yet</span>
              )}
            </div>
            <p className="text-slate-700">
              <span className="font-medium">Crew ({log.daily_log_people.length}):</span> {crew.join(", ") || "none picked"}
              {/* Field workers can't read coworkers' names; say how many instead. */}
              {log.daily_log_people.length > crew.length &&
                ` ${crew.length ? "and " : ""}${log.daily_log_people.length - crew.length} more`}
            </p>
            <p className="text-slate-700">
              <span className="font-medium">Weather:</span>{" "}
              {log.weather_summary ?? <span className="text-amber-800">{log.weather_error ?? "not recorded"}</span>}
            </p>
            {log.notes && <p className="whitespace-pre-wrap">{log.notes}</p>}
            {extras.length > 0 && (
              <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-[max-content_1fr]">
                {extras.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className={`font-medium ${label === "Safety incidents" ? "text-red-800" : "text-slate-700"}`}>{label}</dt>
                    <dd className="whitespace-pre-wrap">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {photos.map((p) => {
                  const url = urlFor.get(p.storage_path);
                  return url ? (
                    <a key={p.id} href={url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived links */}
                      <img src={url} alt="Daily log photo" className="h-24 w-24 rounded-md object-cover" />
                    </a>
                  ) : (
                    <span key={p.id} className="flex h-24 w-24 items-center justify-center rounded-md bg-slate-100 text-xs text-slate-500">
                      Photo
                    </span>
                  );
                })}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function formatLogDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric", year: "numeric" }).format(
    new Date(`${iso}T12:00:00Z`),
  );
}

/** The oldest log date shown, in the company's time zone. */
function firstDayShown(timeZone: string) {
  return addDays(localDate(new Date(), timeZone), -SHOW_DAYS);
}
