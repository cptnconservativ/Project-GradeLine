import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface Access {
  userId: string;
  isOrgAdmin: boolean;
  /** company id → role (admin, office, foreman, field) */
  roles: Map<string, string>;
  canManage: (companyId: string) => boolean;
  canSupervise: (companyId: string) => boolean;
  /** Company admins (and org admins): add people, roles, logins. */
  canAdmin: (companyId: string) => boolean;
}

/**
 * What the signed-in person can do at each company, for showing the right
 * buttons. The database enforces the same rules (row-level security), so this
 * is only for the screen, never for security.
 */
export async function getAccess(supabase: Supabase): Promise<Access | null> {
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return null;

  const [profile, employments] = await Promise.all([
    supabase.from("profiles").select("is_org_admin").eq("id", userId).maybeSingle(),
    supabase.from("employments").select("company_id, role").eq("user_id", userId).eq("active", true),
  ]);
  const isOrgAdmin = profile.data?.is_org_admin ?? false;
  const roles = new Map((employments.data ?? []).map((e) => [e.company_id as string, e.role as string]));

  return {
    userId,
    isOrgAdmin,
    roles,
    canManage: (id) => isOrgAdmin || ["admin", "office"].includes(roles.get(id) ?? ""),
    canSupervise: (id) => isOrgAdmin || ["admin", "office", "foreman"].includes(roles.get(id) ?? ""),
    canAdmin: (id) => isOrgAdmin || roles.get(id) === "admin",
  };
}
