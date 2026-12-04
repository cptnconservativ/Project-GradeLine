import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAccess } from "@/lib/access";
import { IMPORT_KINDS, type ImportKind } from "@/lib/imports";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../site-header";
import { UploadForm } from "./upload-form";

/**
 * Buildertrend imports: upload time clock and schedule exports, and see past
 * imports. Office staff and admins only.
 */
export default function ImportsPage() {
  return (
    <>
      <SiteHeader current="imports" />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <h1 className="text-2xl font-bold">Imports</h1>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <Imports />
        </Suspense>
      </main>
    </>
  );
}

interface BatchRow {
  id: string;
  company_id: string;
  kind: ImportKind;
  file_name: string;
  row_count: number;
  problems: unknown[];
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  companies: { short_name: string; color: string } | null;
  profiles: { full_name: string } | null;
}

async function Imports() {
  await connection();
  const supabase = await createClient();
  const access = await getAccess(supabase);
  const { data: companyRows } = await supabase.from("companies").select("id, name, short_name").order("name");
  const companies = (companyRows ?? []).filter((c) => access?.canManage(c.id));
  if (companies.length === 0) {
    return <p className="text-slate-700">Imports are for office staff and admins.</p>;
  }

  const { data } = await supabase
    .from("import_batches")
    .select(
      "id, company_id, kind, file_name, row_count, problems, period_start, period_end, created_at, companies(short_name, color), profiles(full_name)",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  const batches = (data ?? []) as unknown as BatchRow[];

  return (
    <>
      <Link href="/imports/quickbooks" className="flex items-center justify-between rounded-lg bg-white p-5 shadow-sm hover:ring-2 hover:ring-slate-300">
        <span>
          <span className="block text-lg font-semibold">QuickBooks lists</span>
          <span className="text-sm text-slate-600">Bring in employees, customers, jobs and service items from QuickBooks Desktop, and link employees for payroll.</span>
        </span>
        <span className="text-slate-500">›</span>
      </Link>

      <UploadForm companies={companies} />

      <section>
        <h2 className="mb-3 text-lg font-semibold">Past imports</h2>
        {batches.length === 0 ? (
          <p className="text-sm text-slate-600">Nothing imported yet.</p>
        ) : (
          <div className="overflow-hidden rounded-lg bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-2 font-medium">Company</th>
                  <th className="px-4 py-2 font-medium">Type</th>
                  <th className="px-4 py-2 font-medium">File</th>
                  <th className="px-4 py-2 font-medium">Dates</th>
                  <th className="px-4 py-2 font-medium">Rows</th>
                  <th className="px-4 py-2 font-medium">Skipped</th>
                  <th className="px-4 py-2 font-medium">Imported</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2">
                      <span
                        className="rounded px-2 py-0.5 text-xs font-bold text-white"
                        style={{ backgroundColor: b.companies?.color }}
                      >
                        {b.companies?.short_name}
                      </span>
                    </td>
                    <td className="px-4 py-2">{IMPORT_KINDS[b.kind]?.label ?? b.kind}</td>
                    <td className="px-4 py-2">
                      <Link href={`/imports/${b.id}`} className="font-medium text-blue-700 underline">
                        {b.file_name}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {b.period_start ? `${formatDate(b.period_start)} – ${formatDate(b.period_end!)}` : "–"}
                    </td>
                    <td className="px-4 py-2">{b.row_count}</td>
                    <td className={`px-4 py-2 ${b.problems.length ? "text-amber-700" : "text-slate-500"}`}>
                      {b.problems.length}
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(
                        new Date(b.created_at),
                      )}
                      {b.profiles && ` by ${b.profiles.full_name}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "numeric", day: "numeric", year: "2-digit" }).format(
    new Date(`${iso}T12:00:00Z`),
  );
}
