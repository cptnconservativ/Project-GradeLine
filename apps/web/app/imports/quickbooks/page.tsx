import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAccess } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../../site-header";
import { QbImportForm, RosterLink } from "./qb-controls";

/**
 * QuickBooks Desktop lists: import employees (roster), customers, jobs and
 * service items, and link each roster name to a GradeLine person so payroll
 * exports use the exact QuickBooks name. Office staff and admins only.
 */
export default function QuickBooksImportPage() {
  return (
    <>
      <SiteHeader current="imports" />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <div>
          <Link href="/imports" className="text-sm text-slate-600 underline">
            ‹ Imports
          </Link>
          <h1 className="text-2xl font-bold">QuickBooks lists</h1>
        </div>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <QuickBooks />
        </Suspense>
      </main>
    </>
  );
}

interface RosterRow {
  id: string;
  company_id: string;
  qb_name: string;
  email: string | null;
  phone: string | null;
  active: boolean;
  employment_id: string | null;
}

async function QuickBooks() {
  await connection();
  const supabase = await createClient();
  const access = await getAccess(supabase);
  const { data: companyRows } = await supabase.from("companies").select("id, name, short_name, color").order("name");
  const companies = (companyRows ?? []).filter((c) => access?.canManage(c.id));
  if (companies.length === 0) return <p className="text-slate-700">QuickBooks imports are for office staff and admins.</p>;

  const [rosterResult, peopleResult] = await Promise.all([
    supabase.from("qb_employees").select("id, company_id, qb_name, email, phone, active, employment_id").order("qb_name"),
    supabase.from("employments").select("id, company_id, active, profiles(full_name)"),
  ]);
  const roster = (rosterResult.data ?? []) as RosterRow[];
  const people = ((peopleResult.data ?? []) as unknown as { id: string; company_id: string; active: boolean; profiles: { full_name: string } | null }[])
    .map((p) => ({ id: p.id, companyId: p.company_id, name: `${p.profiles?.full_name ?? "?"}${p.active ? "" : " (inactive)"}` }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <QbImportForm companies={companies.map((c) => ({ id: c.id, name: c.name }))} />

      {companies.map((c) => {
        const rows = roster.filter((r) => r.company_id === c.id);
        const companyPeople = people.filter((p) => p.companyId === c.id);
        const linked = new Set(rows.map((r) => r.employment_id).filter(Boolean));
        const unlinkedPeople = companyPeople.filter((p) => !linked.has(p.id));
        return (
          <section key={c.id} className="rounded-lg bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <span className="rounded px-2 py-0.5 text-sm font-bold text-white" style={{ backgroundColor: c.color }}>
                {c.short_name}
              </span>
              Employee roster
            </h2>
            <p className="mb-3 text-sm text-slate-600">
              Link each QuickBooks employee to their GradeLine login. The link sets the exact name used on payroll exports. People
              without a GradeLine login yet stay &quot;Not linked&quot; until an admin creates their account.
            </p>
            {rows.length === 0 ? (
              <p className="text-sm text-slate-500">No QuickBooks employees imported yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-slate-600">
                  <tr>
                    <th className="py-1 font-medium">QuickBooks name</th>
                    <th className="py-1 font-medium">Contact</th>
                    <th className="py-1 font-medium">GradeLine person</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={`border-t border-slate-100 ${r.active ? "" : "text-slate-400"}`}>
                      <td className="py-1.5 font-medium">
                        {r.qb_name}
                        {!r.active && " (inactive in QuickBooks)"}
                      </td>
                      <td className="py-1.5 text-slate-500">{[r.email, r.phone].filter(Boolean).join(" · ")}</td>
                      <td className="py-1.5">
                        <RosterLink rosterId={r.id} employmentId={r.employment_id} people={companyPeople} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {rows.length > 0 && unlinkedPeople.length > 0 && (
              <p className="mt-3 text-xs text-amber-800">
                GradeLine people not linked to a QuickBooks name: {unlinkedPeople.map((p) => p.name).join(", ")}.
              </p>
            )}
          </section>
        );
      })}
    </>
  );
}
