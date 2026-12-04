"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Company holidays (office). Row-level security limits this to office staff. */

export type HolidayState = { error?: string; ok?: boolean } | undefined;

export async function addHoliday(_prev: HolidayState, formData: FormData): Promise<HolidayState> {
  const day = String(formData.get("day") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const companyIds = formData.getAll("companyId").map(String);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Pick the day." };
  if (!name) return { error: "Name the holiday." };
  if (companyIds.length === 0) return { error: "Pick at least one company." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("company_holidays")
    .upsert(companyIds.map((company_id) => ({ company_id, day, name })), { onConflict: "company_id,day" });
  if (error) return { error: error.message.includes("row-level security") ? "Only office staff can change holidays." : error.message };
  refresh();
  return { ok: true };
}

export async function removeHoliday(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.from("company_holidays").delete().eq("id", String(formData.get("holidayId") ?? ""));
  if (error) throw new Error(error.message);
  refresh();
}
