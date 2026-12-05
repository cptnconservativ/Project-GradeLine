"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type PasswordState = { error?: string; ok?: boolean } | undefined;

/** Change your own password (also ends a temporary password from the People page). */
export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters. A few words in a row is easy to remember." };
  if (password !== confirm) return { error: "The two passwords don't match." };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const wasTemporary = Boolean(
    (claims?.claims.user_metadata as { must_change_password?: boolean } | undefined)?.must_change_password,
  );
  const { error } = await supabase.auth.updateUser({ password, data: { must_change_password: false } });
  if (error) {
    if (error.code === "same_password") return { error: "Pick a password different from the temporary one." };
    if (error.code === "weak_password") return { error: "That password is too easy to guess. Try a longer one." };
    return { error: error.message };
  }
  // New sign-in token without the "temporary password" mark.
  await supabase.auth.refreshSession();
  if (wasTemporary) redirect("/");
  return { ok: true };
}
