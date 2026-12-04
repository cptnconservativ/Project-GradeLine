"use server";

import { crashSchedule, criticalPath, localDate, parsePredecessors, ScheduleError } from "@gradeline/core";
import { refresh } from "next/cache";
import { getAccess } from "@/lib/access";
import { loadJobSchedule } from "@/lib/schedule";
import { createClient } from "@/lib/supabase/server";

/**
 * Schedule changes. Row-level security decides who may do each one: foremen
 * and office build the schedule and log rain days; only office staff delete
 * activities, save baselines, change job settings and use crash costs.
 */

export type ScheduleState = { error?: string; ok?: boolean; message?: string } | undefined;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function optionalDate(formData: FormData, key: string): string | null | "bad" {
  const v = text(formData, key);
  if (!v) return null;
  return DATE.test(v) ? v : "bad";
}

function optionalInt(formData: FormData, key: string): number | null | "bad" {
  const v = text(formData, key);
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 3650 ? n : "bad";
}

function friendly(message: string) {
  if (message.includes("row-level security") || message.includes("permission denied")) {
    return "You don't have permission to change this schedule.";
  }
  if (message.includes("schedule_items_pert_range")) return "The best case can't be longer than the worst case.";
  if (message.includes("schedule_items_actual_order")) return "The actual finish is before the actual start.";
  if (message.includes("schedule_items_finish_needs_start")) return "Enter when it actually started, too.";
  return message;
}

/** Add or edit one activity, including its predecessors ("3FS+2, 5SS"). */
export async function saveActivity(_prev: ScheduleState, formData: FormData): Promise<ScheduleState> {
  const jobId = text(formData, "jobId");
  const companyId = text(formData, "companyId");
  const itemId = text(formData, "itemId") || null;
  const title = text(formData, "title");
  const duration = optionalInt(formData, "duration");
  const optimistic = optionalInt(formData, "optimistic");
  const pessimistic = optionalInt(formData, "pessimistic");
  const notBefore = optionalDate(formData, "notBefore");
  const actualStart = optionalDate(formData, "actualStart");
  const actualFinish = optionalDate(formData, "actualFinish");
  const percent = Math.max(0, Math.min(100, Number(text(formData, "percent") || 0)));

  if (!title) return { error: "What's the activity called?" };
  if (duration === null || duration === "bad") return { error: "Duration: a whole number of work days (0 for a milestone)." };
  if (optimistic === "bad" || pessimistic === "bad") return { error: "Best and worst case: whole numbers of work days." };
  if ((optimistic === null) !== (pessimistic === null)) return { error: "Enter both the best and the worst case, or neither." };
  if (optimistic !== null && pessimistic !== null && !(optimistic <= duration && duration <= pessimistic)) {
    return { error: "The likely duration should be between the best and worst case." };
  }
  if ([notBefore, actualStart, actualFinish].includes("bad")) return { error: "Dates must be real dates." };

  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("time_zone").eq("id", companyId).maybeSingle();
  const today = localDate(new Date(), company?.time_zone ?? "America/Chicago");
  const { data: items } = await supabase
    .from("schedule_items")
    .select("id, sort_order")
    .eq("job_id", jobId)
    .order("sort_order")
    .order("created_at");
  const ordered = (items ?? []) as { id: string; sort_order: number }[];

  // Predecessors: row numbers → activity ids, and no loops.
  const { refs, errors } = parsePredecessors(text(formData, "predecessors"));
  if (errors.length) return { error: errors.join(" ") };
  const links: { predecessor_id: string; link_type: string; lag_days: number }[] = [];
  for (const ref of refs) {
    const pred = ordered[ref.row - 1];
    if (!pred) return { error: `There is no row ${ref.row}.` };
    if (pred.id === itemId) return { error: "An activity can't wait for itself." };
    links.push({ predecessor_id: pred.id, link_type: ref.type, lag_days: ref.lag });
  }
  if (itemId && links.length > 0) {
    const { data: existing } = await supabase.from("schedule_links").select("predecessor_id, successor_id, link_type, lag_days").eq("job_id", jobId);
    const all = ((existing ?? []) as { predecessor_id: string; successor_id: string; link_type: string; lag_days: number }[])
      .filter((l) => l.successor_id !== itemId)
      .concat(links.map((l) => ({ ...l, successor_id: itemId })));
    try {
      criticalPath(
        ordered.map((o) => ({
          id: o.id,
          duration: 1,
          predecessors: all
            .filter((l) => l.successor_id === o.id)
            .map((l) => ({ predecessorId: l.predecessor_id, type: l.link_type as "FS", lag: l.lag_days })),
        })),
      );
    } catch (error) {
      if (error instanceof ScheduleError) return { error: "Those predecessors would make a loop (this activity would end up waiting for itself)." };
      throw error;
    }
  }

  const values = {
    title,
    phase: text(formData, "phase") || null,
    assigned_to: text(formData, "assignedTo") || null,
    duration_days: duration,
    optimistic_days: optimistic,
    pessimistic_days: pessimistic,
    start_date: notBefore,
    end_date: null,
    percent_complete: percent,
    actual_start: actualStart ?? (percent > 0 ? today : null),
    actual_finish: actualFinish ?? null,
    notes: text(formData, "notes") || null,
  };
  if (percent === 100 && !values.actual_finish) values.actual_finish = today;
  if (percent < 100 && actualFinish === null) values.actual_finish = null;

  let id = itemId;
  if (id) {
    const { error } = await supabase.from("schedule_items").update(values).eq("id", id);
    if (error) return { error: friendly(error.message) };
  } else {
    const nextOrder = ordered.reduce((m, o) => Math.max(m, o.sort_order), 0) + 1;
    const { data, error } = await supabase
      .from("schedule_items")
      .insert({ ...values, company_id: companyId, job_id: jobId, sort_order: nextOrder })
      .select("id")
      .single();
    if (error) return { error: friendly(error.message) };
    id = data.id as string;
  }

  const removed = await supabase.from("schedule_links").delete().eq("successor_id", id);
  if (removed.error) return { error: friendly(removed.error.message) };
  if (links.length > 0) {
    const { error } = await supabase
      .from("schedule_links")
      .insert(links.map((l) => ({ ...l, successor_id: id, company_id: companyId, job_id: jobId })));
    if (error) return { error: friendly(error.message) };
  }

  refresh();
  return { ok: true };
}

/** Quick progress update from the activity list. Sets actual dates the first time. */
export async function updateProgress(formData: FormData) {
  const id = text(formData, "itemId");
  const percent = Math.max(0, Math.min(100, Number(text(formData, "percent") || 0)));
  const supabase = await createClient();
  const { data: item } = await supabase
    .from("schedule_items")
    .select("actual_start, actual_finish, companies(time_zone)")
    .eq("id", id)
    .maybeSingle();
  if (!item) return;
  const today = localDate(new Date(), (item as unknown as { companies: { time_zone: string } }).companies.time_zone);
  const { error } = await supabase
    .from("schedule_items")
    .update({
      percent_complete: percent,
      actual_start: percent > 0 ? (item.actual_start ?? today) : null,
      actual_finish: percent === 100 ? (item.actual_finish ?? today) : null,
    })
    .eq("id", id);
  if (error) throw new Error(friendly(error.message));
  refresh();
}

/** Move an activity up or down the list (changes row numbers, not dates). */
export async function moveActivity(formData: FormData) {
  const jobId = text(formData, "jobId");
  const id = text(formData, "itemId");
  const direction = text(formData, "direction") === "up" ? -1 : 1;
  const supabase = await createClient();
  const { data } = await supabase.from("schedule_items").select("id").eq("job_id", jobId).order("sort_order").order("created_at");
  const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
  const i = ids.indexOf(id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  for (const [index, itemId] of ids.entries()) {
    const { error } = await supabase.from("schedule_items").update({ sort_order: index + 1 }).eq("id", itemId);
    if (error) throw new Error(friendly(error.message));
  }
  refresh();
}

export async function deleteActivity(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.from("schedule_items").delete().eq("id", text(formData, "itemId"));
  if (error) throw new Error(friendly(error.message));
  refresh();
}

/** Log a day lost to weather; the schedule skips it. */
export async function logLostDay(_prev: ScheduleState, formData: FormData): Promise<ScheduleState> {
  const day = text(formData, "day");
  if (!DATE.test(day)) return { error: "Pick the day." };
  const supabase = await createClient();
  const { error } = await supabase.from("job_lost_days").insert({
    company_id: text(formData, "companyId"),
    job_id: text(formData, "jobId"),
    day,
    reason: text(formData, "reason") || "Weather",
  });
  if (error) return { error: error.message.includes("duplicate") ? "That day is already logged." : friendly(error.message) };
  refresh();
  return { ok: true };
}

export async function removeLostDay(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.from("job_lost_days").delete().eq("id", text(formData, "lostDayId"));
  if (error) throw new Error(friendly(error.message));
  refresh();
}

/** Job schedule settings (office): work week, start, required finish. */
export async function saveScheduleSettings(_prev: ScheduleState, formData: FormData): Promise<ScheduleState> {
  const workDays = text(formData, "workDays");
  const scheduleStart = optionalDate(formData, "scheduleStart");
  const finishBy = optionalDate(formData, "finishBy");
  if (scheduleStart === "bad" || finishBy === "bad") return { error: "Dates must be real dates." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .update({
      work_days: workDays === "company" ? null : Number(workDays),
      schedule_start: scheduleStart,
      finish_by: finishBy,
    })
    .eq("id", text(formData, "jobId"))
    .select("id");
  if (error) return { error: friendly(error.message) };
  if (!data || data.length === 0) return { error: "Only office staff can change job settings." };
  refresh();
  return { ok: true };
}

/** Save the current dates as the baseline, to measure slippage against later. */
export async function saveBaseline(formData: FormData) {
  const jobId = text(formData, "jobId");
  const clear = text(formData, "clear") === "1";
  const supabase = await createClient();
  const schedule = await loadJobSchedule(supabase, jobId, { canSeeCosts: false });
  if (!schedule) return;
  const access = await getAccess(supabase);
  if (!access?.canManage(schedule.job.companyId)) throw new Error("Only office staff can save a baseline.");
  for (const a of schedule.activities) {
    const { error } = await supabase
      .from("schedule_items")
      .update(clear ? { baseline_start: null, baseline_finish: null } : { baseline_start: a.start, baseline_finish: a.finish })
      .eq("id", a.id);
    if (error) throw new Error(friendly(error.message));
  }
  await supabase.from("jobs").update({ baseline_saved_at: clear ? null : new Date().toISOString() }).eq("id", jobId);
  refresh();
}

/** Crash data for every activity on the job (office). Blank = can't be shortened. */
export async function saveCrashData(_prev: ScheduleState, formData: FormData): Promise<ScheduleState> {
  const companyId = text(formData, "companyId");
  const ids = formData.getAll("itemId").map(String);
  const upserts: { item_id: string; company_id: string; crash_days: number; crash_cost_per_day: number }[] = [];
  const clears: string[] = [];
  for (const id of ids) {
    const days = text(formData, `crashDays_${id}`);
    const cost = text(formData, `cost_${id}`).replace(/[$,]/g, "");
    const duration = Number(text(formData, `duration_${id}`));
    if (!days && !cost) {
      clears.push(id);
      continue;
    }
    const d = Number(days);
    const c = Number(cost);
    if (!Number.isInteger(d) || d < 0 || !Number.isFinite(c) || c < 0) {
      return { error: "Shortest duration must be a whole number of days and cost per day a dollar amount." };
    }
    if (d > duration) return { error: "The shortest duration can't be longer than the planned duration." };
    upserts.push({ item_id: id, company_id: companyId, crash_days: d, crash_cost_per_day: c });
  }
  const supabase = await createClient();
  if (upserts.length) {
    const { error } = await supabase.from("schedule_item_crash").upsert(upserts, { onConflict: "item_id" });
    if (error) return { error: friendly(error.message) };
  }
  if (clears.length) {
    const { error } = await supabase.from("schedule_item_crash").delete().in("item_id", clears);
    if (error) return { error: friendly(error.message) };
  }
  refresh();
  return { ok: true, message: "Saved." };
}

/** Apply a crash plan: set the shortened durations. */
export async function applyCrash(formData: FormData) {
  const jobId = text(formData, "jobId");
  const target = text(formData, "target");
  if (!DATE.test(target)) throw new Error("Pick a target finish date.");
  const supabase = await createClient();
  const access = await getAccess(supabase);
  const schedule = await loadJobSchedule(supabase, jobId, { canSeeCosts: true });
  if (!schedule || !access?.canManage(schedule.job.companyId)) throw new Error("Only office staff can crash a schedule.");
  const result = crashSchedule(
    schedule.inputs,
    schedule.activities.filter((a) => a.crash).map((a) => ({ id: a.id, crashDuration: a.crash!.crashDays, costPerDay: a.crash!.costPerDay })),
    schedule.calendar.indexOnOrBefore(target) + 1,
    { projectStart: schedule.projectStart, dataDate: schedule.dataDate },
  );
  for (const a of schedule.activities) {
    const next = result.durations.get(a.id)!;
    if (next !== a.duration) {
      const { error } = await supabase.from("schedule_items").update({ duration_days: next }).eq("id", a.id);
      if (error) throw new Error(friendly(error.message));
    }
  }
  refresh();
}
