import "server-only";

import { getAccess } from "@/lib/access";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Companies the signed-in person can add jobs to, and their customers. */
export async function loadJobFormData(supabase: Supabase) {
  const access = await getAccess(supabase);
  const [companiesResult, customersResult] = await Promise.all([
    supabase.from("companies").select("id, name").order("name"),
    supabase.from("customers").select("company_id, name").eq("active", true).order("name"),
  ]);
  const companies = (companiesResult.data ?? []).filter((c) => access?.canManage(c.id as string)) as { id: string; name: string }[];
  const customers = (customersResult.data ?? []).map((c) => ({ companyId: c.company_id as string, name: c.name as string }));
  return { companies, customers };
}
