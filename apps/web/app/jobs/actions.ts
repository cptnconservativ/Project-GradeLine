"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Job page changes. The database decides who may do each one. */

export type JobActionState = { error?: string; ok?: boolean } | undefined;

export async function addScheduleItem(_prev: JobActionState, formData: FormData): Promise<JobActionState> {
  const jobId = String(formData.get("jobId") ?? "");
  const companyId = String(formData.get("companyId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const startDate = String(formData.get("startDate") ?? "");
  const endDate = String(formData.get("endDate") ?? "") || startDate;
  const assignedTo = String(formData.get("assignedTo") ?? "").trim() || null;

  if (!title) return { error: "What's being done?" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return { error: "Pick a start date." };
  if (endDate < startDate) return { error: "The end date is before the start date." };

  const supabase = await createClient();
  const { error } = await supabase.from("schedule_items").insert({
    company_id: companyId,
    job_id: jobId,
    title,
    start_date: startDate,
    end_date: endDate,
    assigned_to: assignedTo,
  });
  if (error) return { error: error.message.includes("row-level security") ? "Only foremen and the office can add to the schedule." : error.message };
  refresh();
  return { ok: true };
}

export async function updateScheduleProgress(formData: FormData) {
  const id = String(formData.get("itemId") ?? "");
  const percent = Math.max(0, Math.min(100, Number(formData.get("percent") ?? 0)));
  const supabase = await createClient();
  const { error } = await supabase.from("schedule_items").update({ percent_complete: percent }).eq("id", id);
  if (error) throw new Error(error.message);
  refresh();
}

export async function deleteJobFile(formData: FormData) {
  const fileId = String(formData.get("fileId") ?? "");
  const supabase = await createClient();
  const { data: file } = await supabase.from("job_files").select("storage_path").eq("id", fileId).maybeSingle();
  if (!file) return;
  // Remove the record first: if that's refused (not office staff), the file stays.
  const { error } = await supabase.from("job_files").delete().eq("id", fileId);
  if (error) throw new Error(error.message);
  await supabase.storage.from("job-files").remove([file.storage_path]);
  refresh();
}
