import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../../site-header";
import { JobForm } from "../job-form";
import { loadJobFormData } from "../job-form-data";

/** Add a job (office staff and admins). */
export default function NewJobPage(props: PageProps<"/jobs/new">) {
  return (
    <>
      <SiteHeader current="jobs" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
        <Link href="/jobs" className="text-sm text-slate-600 underline">
          ‹ All jobs
        </Link>
        <h1 className="text-2xl font-bold">New job</h1>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <NewJob searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function NewJob({ searchParams }: Pick<PageProps<"/jobs/new">, "searchParams">) {
  await connection();
  const params = await searchParams;
  const supabase = await createClient();
  const { companies, customers } = await loadJobFormData(supabase);
  if (companies.length === 0) return <p className="text-slate-700">Only office staff and admins can add jobs.</p>;
  const companyId = companies.find((c) => c.id === params.company)?.id ?? companies[0]!.id;
  return (
    <JobForm
      companies={companies}
      customers={customers}
      values={{
        companyId,
        number: "",
        name: "",
        customerName: "",
        status: "active",
        jobType: "",
        address: "",
        location: "",
        radiusFeet: 500,
        qbCustomerJob: "",
        notes: "",
      }}
    />
  );
}
