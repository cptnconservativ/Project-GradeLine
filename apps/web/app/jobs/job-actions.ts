"use server";

import { FEET_PER_METER, parseLocation } from "@gradeline/core";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type JobFormState = { error?: string } | undefined;

/**
 * Creates or updates a job. Only office staff and admins can (the database's
 * row-level security refuses anyone else). A customer typed in that doesn't
 * exist yet is added for that company.
 */
export async function saveJob(_prev: JobFormState, formData: FormData): Promise<JobFormState> {
  const get = (name: string) => String(formData.get(name) ?? "").trim();
  const id = get("id");
  const companyId = get("companyId");
  const name = get("name");
  if (!companyId) return { error: "Pick the company." };
  if (!name) return { error: "Give the job a name." };

  const locationText = get("location");
  const location = locationText ? parseLocation(locationText) : null;
  if (locationText && !location) {
    return {
      error:
        "Couldn't read that location. Paste coordinates like 43.4813, -96.7893 or a Google Maps link (open the spot in Google Maps and copy the address bar).",
    };
  }
  const radiusFeet = Number(get("radiusFeet") || 500);
  const radiusMeters = Math.round(radiusFeet / FEET_PER_METER);
  if (!Number.isFinite(radiusFeet) || radiusMeters < 25 || radiusMeters > 5000) {
    return { error: "The job site radius must be between 100 and 16,000 feet." };
  }

  const supabase = await createClient();

  // Customer: match by name (any capitalization), or add a new one.
  let customerId: string | null = null;
  const customerName = get("customerName");
  if (customerName) {
    const { data: existing } = await supabase
      .from("customers")
      .select("id")
      .eq("company_id", companyId)
      .ilike("name", customerName.replace(/[%_\\]/g, "\\$&"))
      .limit(1)
      .maybeSingle();
    if (existing) {
      customerId = existing.id as string;
    } else {
      const { data: created, error } = await supabase
        .from("customers")
        .insert({ company_id: companyId, name: customerName })
        .select("id")
        .single();
      if (error) return { error: friendly(error.message) };
      customerId = created.id as string;
    }
  }

  const row = {
    company_id: companyId,
    number: get("number") || null,
    name,
    customer_id: customerId,
    status: get("status") || "active",
    job_type: get("jobType") || null,
    address: get("address") || null,
    latitude: location?.latitude ?? null,
    longitude: location?.longitude ?? null,
    geofence_radius_m: radiusMeters,
    qb_customer_job: get("qbCustomerJob") || null,
    notes: get("notes") || null,
  };

  if (id) {
    const { data, error } = await supabase.from("jobs").update(row).eq("id", id).select("id");
    if (error) return { error: friendly(error.message) };
    if (!data?.length) return { error: "Only office staff can change jobs." };
    redirect(`/jobs/${id}`);
  }
  const { data, error } = await supabase.from("jobs").insert(row).select("id").single();
  if (error) return { error: friendly(error.message) };
  redirect(`/jobs/${data.id}`);
}

function friendly(message: string): string {
  if (message.includes("jobs_company_id_number_key")) return "Another job at this company already has that job number.";
  if (message.includes("row-level security")) return "Only office staff can add or change jobs.";
  return `Could not save: ${message}`;
}
