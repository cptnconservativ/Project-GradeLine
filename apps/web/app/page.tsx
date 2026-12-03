import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "./site-header";

/**
 * Home dashboard: who is clocked in right now, and active jobs by company.
 * Everything shown is filtered by the database's row-level security, so each
 * person only sees the companies they work for.
 */
export default function HomePage() {
  return (
    <>
      <SiteHeader current="dashboard" />
      <main className="mx-auto w-full max-w-6xl p-6">
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <Dashboard />
        </Suspense>
      </main>
    </>
  );
}

interface CompanyRow {
  id: string;
  name: string;
  short_name: string;
  color: string;
  time_zone: string;
}

interface JobRow {
  id: string;
  company_id: string;
  number: string | null;
  name: string;
  status: string;
  address: string | null;
  customers: { name: string } | null;
}

interface OpenEntryRow {
  id: string;
  company_id: string;
  clock_in: string;
  jobs: { number: string | null; name: string } | null;
  cost_codes: { code: string; name: string } | null;
  equipment: { unit_number: string } | null;
  employments: { profiles: { full_name: string } | null } | null;
}

async function Dashboard() {
  // Per-person, per-request data: render at request time. (The Supabase client
  // reads the clock to check the sign-in session.)
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;

  const [profileResult, companiesResult, jobsResult, openResult] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", userId ?? "").maybeSingle(),
    supabase.from("companies").select("id, name, short_name, color, time_zone").order("name"),
    supabase
      .from("jobs")
      .select("id, company_id, number, name, status, address, customers(name)")
      .in("status", ["active", "scheduled"])
      .order("number"),
    supabase
      .from("time_entries")
      .select(
        "id, company_id, clock_in, jobs(number, name), cost_codes(code, name), equipment(unit_number), employments(profiles(full_name))",
      )
      .eq("status", "open")
      .order("clock_in"),
  ]);

  const error = companiesResult.error ?? jobsResult.error ?? openResult.error;
  if (error) {
    return <p className="text-red-700">Could not load data: {error.message}</p>;
  }

  const companies = (companiesResult.data ?? []) as CompanyRow[];
  const jobs = (jobsResult.data ?? []) as unknown as JobRow[];
  const openEntries = (openResult.data ?? []) as unknown as OpenEntryRow[];
  const companyById = new Map(companies.map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm text-slate-600">
          Signed in as {profileResult.data?.full_name ?? "unknown user"}
        </p>
      </div>

      <section>
        <h2 className="mb-3 text-lg font-semibold">On the clock now ({openEntries.length})</h2>
        {openEntries.length === 0 ? (
          <p className="text-sm text-slate-600">Nobody is clocked in.</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg bg-white shadow-sm">
            {openEntries.map((entry) => {
              const company = companyById.get(entry.company_id);
              return (
                <li key={entry.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  {company && <CompanyBadge company={company} />}
                  <span className="font-medium">{entry.employments?.profiles?.full_name}</span>
                  <span className="text-slate-600">
                    {entry.jobs?.number} {entry.jobs?.name}
                    {entry.cost_codes && ` · ${entry.cost_codes.code} ${entry.cost_codes.name}`}
                    {entry.equipment && ` · ${entry.equipment.unit_number}`}
                  </span>
                  <span className="ml-auto text-slate-500">
                    since {formatTime(entry.clock_in, company?.time_zone)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {companies.map((company) => {
        const companyJobs = jobs.filter((j) => j.company_id === company.id);
        return (
          <section key={company.id}>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <CompanyBadge company={company} />
              {company.name}: active and scheduled jobs ({companyJobs.length})
            </h2>
            <div className="overflow-hidden rounded-lg bg-white shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2 font-medium">Job #</th>
                    <th className="px-4 py-2 font-medium">Name</th>
                    <th className="px-4 py-2 font-medium">Customer</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {companyJobs.map((job) => (
                    <tr key={job.id}>
                      <td className="px-4 py-2 font-mono">{job.number}</td>
                      <td className="px-4 py-2">
                        <Link href={`/jobs/${job.id}`} className="text-blue-700 underline">
                          {job.name}
                        </Link>
                      </td>
                      <td className="px-4 py-2">{job.customers?.name}</td>
                      <td className="px-4 py-2 capitalize">{job.status.replace("_", " ")}</td>
                      <td className="px-4 py-2 text-slate-600">{job.address}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function CompanyBadge({ company }: { company: CompanyRow }) {
  return (
    <span
      className="rounded px-2 py-0.5 text-xs font-bold text-white"
      style={{ backgroundColor: company.color }}
    >
      {company.short_name}
    </span>
  );
}

function formatTime(iso: string, timeZone = "America/Chicago") {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
