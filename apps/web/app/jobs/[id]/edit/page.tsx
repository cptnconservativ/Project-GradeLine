import { FEET_PER_METER, formatLocation } from "@gradeline/core";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../../../site-header";
import { JobForm } from "../../job-form";
import { loadJobFormData } from "../../job-form-data";

/** Edit a job's details and job site (office staff and admins). */
export default function EditJobPage(props: PageProps<"/jobs/[id]/edit">) {
  return (
    <>
      <SiteHeader current="jobs" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <EditJob params={props.params} />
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
  job_type: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  qb_customer_job: string | null;
  notes: string | null;
  customers: { name: string } | null;
  companies: { name: string } | null;
}

async function EditJob({ params }: Pick<PageProps<"/jobs/[id]/edit">, "params">) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const [{ data }, { companies, customers }] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, company_id, number, name, status, job_type, address, latitude, longitude, geofence_radius_m, qb_customer_job, notes, customers(name), companies(name)",
      )
      .eq("id", id)
      .maybeSingle(),
    loadJobFormData(supabase),
  ]);
  const job = data as unknown as JobRow | null;
  if (!job) return <p className="text-slate-700">This job doesn&apos;t exist, or you can&apos;t see it.</p>;
  if (!companies.some((c) => c.id === job.company_id)) {
    return <p className="text-slate-700">Only office staff and admins can change jobs.</p>;
  }
  return (
    <>
      <Link href={`/jobs/${job.id}`} className="text-sm text-slate-600 underline">
        ‹ {job.number} {job.name}
      </Link>
      <h1 className="text-2xl font-bold">Edit job</h1>
      <p className="-mt-4 text-sm text-slate-600">{job.companies?.name}</p>
      <JobForm
        companies={companies}
        customers={customers}
        values={{
          id: job.id,
          companyId: job.company_id,
          number: job.number ?? "",
          name: job.name,
          customerName: job.customers?.name ?? "",
          status: job.status,
          jobType: job.job_type ?? "",
          address: job.address ?? "",
          location:
            job.latitude !== null && job.longitude !== null
              ? formatLocation({ latitude: Number(job.latitude), longitude: Number(job.longitude) })
              : "",
          radiusFeet: Math.round((job.geofence_radius_m * FEET_PER_METER) / 10) * 10,
          qbCustomerJob: job.qb_customer_job ?? "",
          notes: job.notes ?? "",
        }}
      />
    </>
  );
}
