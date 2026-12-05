"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/**
 * People page changes. Logins (new person, password reset, sign-in email) go
 * through the admin-users server function on Supabase, which holds the secret
 * key; this app never does. Everything else is saved as the signed-in admin,
 * and the database decides who may change what.
 */

export type PeopleState =
  | { error?: string; ok?: boolean; temporaryPassword?: string; name?: string; email?: string; existingLogin?: boolean }
  | undefined;

type FunctionAnswer = { ok?: boolean; error?: string; temporaryPassword?: string; existingLogin?: boolean };

async function callAdminUsers(body: Record<string, unknown>): Promise<FunctionAnswer> {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke<FunctionAnswer>("admin-users", { body });
  if (error) {
    // The function answers refusals with a JSON { error } and a 4xx status.
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === "function") {
      try {
        const answer = (await context.json()) as FunctionAnswer;
        if (answer.error) return { error: answer.error };
      } catch {
        // fall through
      }
    }
    return { error: "Could not reach the login service. Try again in a minute." };
  }
  return data ?? { error: "No answer from the login service." };
}

function friendly(message: string): string {
  if (message.includes("row-level security") || message.includes("violates row-level")) {
    return "Only a company admin can change this.";
  }
  if (message.includes("employments_crew_id_company_id_fkey")) return "That crew belongs to another company.";
  return message;
}

/** Adds a person: a new login with a temporary password, or a job at this company for someone who already has a login. */
export async function addPerson(_prev: PeopleState, formData: FormData): Promise<PeopleState> {
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const answer = await callAdminUsers({
    action: "create",
    companyId: get("companyId"),
    fullName: get("fullName"),
    email: get("email"),
    phone: get("phone"),
    role: get("role"),
    crewId: get("crewId"),
    laborClass: get("laborClass"),
    hiredOn: get("hiredOn"),
  });
  if (answer.error) return { error: answer.error };
  refresh();
  return {
    ok: true,
    temporaryPassword: answer.temporaryPassword,
    existingLogin: answer.existingLogin,
    name: get("fullName"),
    email: get("email").toLowerCase(),
  };
}

/** Role, crew, labor class, hire date and active, for one job (employment). */
export async function updateEmployment(_prev: PeopleState, formData: FormData): Promise<PeopleState> {
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employments")
    .update({
      role: get("role"),
      crew_id: get("crewId") || null,
      labor_class: get("laborClass") || null,
      hired_on: get("hiredOn") || null,
      active: formData.get("active") === "on",
    })
    .eq("id", get("employmentId"))
    .select("id");
  if (error) return { error: friendly(error.message) };
  if ((data ?? []).length === 0) return { error: "Only a company admin can change this." };

  // Name, phone and sign-in email belong to the person (both companies).
  const userId = get("userId");
  if (formData.has("fullName")) {
    const { error: personError } = await supabase.rpc("update_person", {
      p_user: userId,
      p_full_name: get("fullName"),
      p_phone: get("phone"),
    });
    if (personError) return { error: friendly(personError.message) };
  }
  const email = get("email").toLowerCase();
  if (email && email !== get("oldEmail").toLowerCase()) {
    const answer = await callAdminUsers({ action: "change_email", userId, email });
    if (answer.error) return { error: answer.error };
  }
  refresh();
  return { ok: true };
}

/** A new temporary password for someone who forgot theirs. */
export async function resetPassword(_prev: PeopleState, formData: FormData): Promise<PeopleState> {
  const answer = await callAdminUsers({ action: "reset_password", userId: String(formData.get("userId") ?? "") });
  if (answer.error) return { error: answer.error };
  return { ok: true, temporaryPassword: answer.temporaryPassword };
}

/** Adds a crew to pick on the People page and the foreman's phone. */
export async function addCrew(_prev: PeopleState, formData: FormData): Promise<PeopleState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Enter a crew name." };
  const supabase = await createClient();
  const { error } = await supabase.from("crews").insert({ company_id: String(formData.get("companyId") ?? ""), name });
  if (error) {
    if (error.message.includes("crews_company_id_name_key")) return { error: "There's already a crew with that name." };
    return { error: friendly(error.message) };
  }
  refresh();
  return { ok: true };
}
