import { LOCATION_POLICY } from "@gradeline/core";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAccess } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../site-header";
import { AddCrewForm, AddPersonForm, PersonRow, type Person } from "./people-controls";

/**
 * Who works at each company, their role, crew and login. Company admins add
 * people and change roles; office staff can look.
 */
export default function PeoplePage() {
  return (
    <>
      <SiteHeader current="people" />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <h1 className="text-2xl font-bold">People</h1>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <PeopleList />
        </Suspense>
      </main>
    </>
  );
}

interface EmploymentRow {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  labor_class: string | null;
  crew_id: string | null;
  qb_employee_name: string | null;
  hired_on: string | null;
  active: boolean;
  profiles: { full_name: string; email: string | null; phone: string | null; is_org_admin: boolean } | null;
}

function agreedDate(at: string | undefined, timeZone: string): string | null {
  return at ? new Date(at).toLocaleDateString("en-US", { timeZone }) : null;
}

const ROLE_ORDER = ["admin", "office", "foreman", "field"];

async function PeopleList() {
  await connection();
  const supabase = await createClient();
  const access = await getAccess(supabase);
  const [companiesResult, employmentsResult, crewsResult, agreementsResult] = await Promise.all([
    supabase.from("companies").select("id, name, short_name, color, time_zone").order("name"),
    supabase
      .from("employments")
      .select("id, company_id, user_id, role, labor_class, crew_id, qb_employee_name, hired_on, active, profiles(full_name, email, phone, is_org_admin)"),
    supabase.from("crews").select("id, company_id, name").eq("active", true).order("name"),
    supabase
      .from("location_policy_acknowledgments")
      .select("user_id, acknowledged_at")
      .eq("policy_version", LOCATION_POLICY.version),
  ]);
  const agreedOn = new Map(
    ((agreementsResult.data ?? []) as { user_id: string; acknowledged_at: string }[]).map((a) => [a.user_id, a.acknowledged_at]),
  );
  const companies = (companiesResult.data ?? []).filter((c) => access?.canManage(c.id as string));
  if (companies.length === 0) return <p className="text-slate-700">Only office staff and admins can see the People page.</p>;
  const employments = (employmentsResult.data ?? []) as unknown as EmploymentRow[];
  const crews = (crewsResult.data ?? []) as { id: string; company_id: string; name: string }[];

  return (
    <>
      {companies.map((company) => {
        const canAdmin = access?.canAdmin(company.id as string) ?? false;
        const companyCrews = crews.filter((c) => c.company_id === company.id);
        const people: Person[] = employments
          .filter((e) => e.company_id === company.id)
          .map((e) => ({
            employmentId: e.id,
            userId: e.user_id,
            name: e.profiles?.full_name ?? "(no name)",
            email: e.profiles?.email ?? "",
            phone: e.profiles?.phone ?? "",
            isOrgAdmin: e.profiles?.is_org_admin ?? false,
            role: e.role,
            crewId: e.crew_id,
            crewName: companyCrews.find((c) => c.id === e.crew_id)?.name ?? null,
            laborClass: e.labor_class ?? "",
            qbName: e.qb_employee_name,
            hiredOn: e.hired_on ?? "",
            active: e.active,
            isMe: e.user_id === access?.userId,
            policyAgreedOn: agreedDate(agreedOn.get(e.user_id), company.time_zone as string),
          }))
          .sort(
            (a, b) =>
              Number(b.active) - Number(a.active) ||
              ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
              a.name.localeCompare(b.name),
          );
        const activeCount = people.filter((p) => p.active).length;
        return (
          <section key={company.id} className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <span className="rounded px-2 py-0.5 text-xs font-bold text-white" style={{ backgroundColor: company.color }}>
                {company.short_name}
              </span>
              {company.name} ({activeCount} active)
            </h2>
            {canAdmin ? (
              <div className="flex flex-wrap items-start gap-3">
                <AddPersonForm companyId={company.id as string} crews={companyCrews} />
                <AddCrewForm companyId={company.id as string} />
              </div>
            ) : (
              <p className="text-sm text-slate-600">Only a company admin can add people or change roles.</p>
            )}
            <div className="overflow-x-auto rounded-lg bg-white shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-2 font-medium">Name</th>
                    <th className="px-4 py-2 font-medium">Sign-in email · phone</th>
                    <th className="px-4 py-2 font-medium">Role</th>
                    <th className="px-4 py-2 font-medium">Crew</th>
                    <th className="px-4 py-2 font-medium">Labor class</th>
                    <th className="px-4 py-2 font-medium">QuickBooks name</th>
                    <th className="px-4 py-2 font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map((p) => (
                    <PersonRow key={p.employmentId} person={p} crews={companyCrews} canAdmin={canAdmin} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <p className="text-xs text-slate-500">
        Switching someone off keeps their time and history but stops them signing in (unless they still work at the other
        company). QuickBooks names are linked on the Imports page. &ldquo;Location policy&rdquo; shows when each person agreed, on
        their phone, to what GradeLine records about their location (asked before their first clock-in).
      </p>
    </>
  );
}
