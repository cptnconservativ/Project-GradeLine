"use server";

import { zonedTimeToUtc } from "@gradeline/core";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/**
 * Timesheet changes made by office staff. The database enforces who may do
 * what (row-level security plus the time_entries_guard trigger), so these
 * actions just pass the request along and report problems in plain words.
 * Every change is recorded in the time_entry_events audit trail.
 */

export type ActionState = { error?: string; ok?: boolean } | undefined;

function friendly(message: string): string {
  if (message.includes("office staff")) return message;
  if (message.includes("break_minutes")) return "The break is longer than the shift.";
  if (message.includes("clock_out") && message.includes("check")) return "Clock out must be after clock in.";
  return `Could not save: ${message}`;
}

/** Approves the given entries. Only finished ("submitted") entries change. */
export async function approveEntries(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ids = formData.getAll("entryId").map(String).filter(Boolean);
  if (ids.length === 0) return { error: "Nothing to approve." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("time_entries")
    .update({ status: "approved", review_note: null })
    .in("id", ids)
    // A sent-back entry can be approved once the office has sorted it out.
    .in("status", ["submitted", "rejected"])
    .select("id");
  if (error) return { error: friendly(error.message) };
  if ((data ?? []).length === 0) return { error: "Nothing was approved. Only finished entries can be approved." };

  refresh();
  return { ok: true };
}

/** Sends an entry back to the employee with a reason. */
export async function rejectEntry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("entryId") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!note) return { error: "Say why, so the employee knows what to fix." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("time_entries")
    .update({ status: "rejected", review_note: note })
    .eq("id", id)
    .in("status", ["submitted", "approved"])
    .select("id");
  if (error) return { error: friendly(error.message) };
  if ((data ?? []).length === 0) return { error: "This entry can't be sent back (still open or already exported)." };

  refresh();
  return { ok: true };
}

/** Moves an approved entry back to "submitted" so it can be corrected or re-reviewed. */
export async function unapproveEntry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("entryId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase
    .from("time_entries")
    .update({ status: "submitted" })
    .eq("id", id)
    .eq("status", "approved");
  if (error) return { error: friendly(error.message) };
  refresh();
  return { ok: true };
}

/**
 * Corrects clock times and break. Times arrive as wall-clock times in the
 * company's time zone. A reason is required; it's kept on the entry and the
 * old values are kept in the audit trail.
 */
export async function updateEntry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("entryId") ?? "");
  const timeZone = String(formData.get("timeZone") ?? "");
  const clockInLocal = String(formData.get("clockIn") ?? "");
  const clockOutLocal = String(formData.get("clockOut") ?? "");
  const breakMinutes = Number(formData.get("breakMinutes") ?? 0);
  const reason = String(formData.get("reason") ?? "").trim();

  if (!reason) return { error: "Add a reason for the change." };
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0) return { error: "Break must be whole minutes." };

  let clockIn: string;
  let clockOut: string | null;
  try {
    clockIn = zonedTimeToUtc(clockInLocal, timeZone);
    clockOut = clockOutLocal ? zonedTimeToUtc(clockOutLocal, timeZone) : null;
  } catch {
    return { error: "Enter a valid date and time." };
  }
  if (clockOut && clockOut <= clockIn) return { error: "Clock out must be after clock in." };

  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from("time_entries")
    .select("status")
    .eq("id", id)
    .single();
  if (readError) return { error: friendly(readError.message) };
  if (current.status === "exported") return { error: "Exported time is locked. Fix it in QuickBooks." };

  // Adding a clock-out to an open entry finishes it; removing it reopens the entry.
  const status = !clockOut ? "open" : current.status === "open" ? "submitted" : current.status;
  const { error } = await supabase
    .from("time_entries")
    .update({
      clock_in: clockIn,
      clock_out: clockOut,
      break_minutes: breakMinutes,
      status,
      review_note: `Time corrected: ${reason}`,
    })
    .eq("id", id);
  if (error) return { error: friendly(error.message) };

  refresh();
  return { ok: true };
}
