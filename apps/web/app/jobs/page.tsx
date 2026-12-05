import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAccess } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../site-header";

/** All jobs you can see, by company. Click one for plans, documents, schedule and hours. */
export default function JobsPage() {
  return (
    <>
      <SiteHeader current="jobs" />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <h1 className="text-2xl font-bold">Jobs</h1>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <JobList />
        </Suspense>
      </main>
    </>
  );
}

interface JobRow {
  id: string;
  company_id: string;
  number: string | null;
  name: string;
  status: string;
  address: string | null;
  latitude: number | null;
  customers: { name: string } | null;
  job_files: { count: number }[];
  schedule_items: { count: number }[];
}

const STATUS_ORDER = ["active", "scheduled", "bidding", "on_hold", "complete", "closed"];

async function JobList() {
  await connection();
  const supabase = await createClient();
  const [companiesResult, jobsResult] = await Promise.all([
    supabase.from("companies").select("id, name, short_name, color").order("name"),
    supabase
      .from("jobs")
      .select("id, company_id, number, name, status, address, latitude, customers(name), job_files(count), schedule_items(count)")
      .order("number"),
  ]);
  const jobs = (jobsResult.data ?? []) as unknown as JobRow[];
  const access = await getAccess(supabase);

  return (
    <>
      {(companiesResult.data ?? []).map((company) => {
        const companyJobs = jobs
          .filter((j) => j.company_id === company.id)
          .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
        return (
          <section key={company.id}>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <span className="rounded px-2 py-0.5 text-xs font-bold text-white" style={{ backgroundColor: company.color }}>
                {company.short_name}
              </span>
              {company.name} ({companyJobs.length})
              {access?.canManage(company.id) && (
                <Link
                  href={`/jobs/new?company=${company.id}`}
                  className="ml-auto rounded-md bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white"
                >
                  + New job
                </Link>
              )}
            </h2>
            <div className="overflow-hidden rounded-lg bg-white shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-2 font-medium">Job #</th>
                    <th className="px-4 py-2 font-medium">Name</th>
                    <th className="px-4 py-2 font-medium">Customer</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Files</th>
                    <th className="px-4 py-2 font-medium">Schedule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {companyJobs.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono">{job.number}</td>
                      <td className="px-4 py-2">
                        <Link href={`/jobs/${job.id}`} className="font-medium text-blue-700 underline">
                          {job.name}
                        </Link>
                        {job.address && <div className="text-xs text-slate-500">{job.address}</div>}
                        {job.latitude === null && ["active", "scheduled"].includes(job.status) && (
                          <div className="text-xs font-medium text-amber-800">No map location: clock-ins can&apos;t be checked</div>
                        )}
                      </td>
                      <td className="px-4 py-2">{job.customers?.name}</td>
                      <td className="px-4 py-2 capitalize">{job.status.replace("_", " ")}</td>
                      <td className="px-4 py-2">{job.job_files[0]?.count ?? 0}</td>
                      <td className="px-4 py-2">{job.schedule_items[0]?.count ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
