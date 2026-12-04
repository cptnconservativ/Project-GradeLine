"use client";

import { startTransition, useActionState, useRef } from "react";
import { linkRoster, qbImport, type QbImportState } from "./actions";

type Preview = NonNullable<NonNullable<QbImportState>["preview"]>;

const STATUS: Record<string, { label: string; className: string }> = {
  new: { label: "New", className: "bg-green-100 text-green-800" },
  matched: { label: "Matches", className: "bg-blue-100 text-blue-800" },
  already: { label: "Already in", className: "bg-slate-100 text-slate-600" },
  skipped: { label: "Inactive, skipped", className: "bg-slate-100 text-slate-400" },
};

/**
 * Upload → preview → import. The form keeps the chosen file, so "Import"
 * sends the same file again and the server reads it fresh.
 */
export function QbImportForm({ companies }: { companies: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(qbImport, undefined);
  const form = useRef<HTMLFormElement>(null);
  const submit = (mode: "preview" | "apply") => {
    if (!form.current) return;
    const data = new FormData(form.current);
    data.set("mode", mode);
    startTransition(() => action(data));
  };

  return (
    <form
      ref={form}
      className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        submit("preview");
      }}
    >
      <h2 className="text-lg font-semibold">Import QuickBooks lists</h2>
      <div className="text-sm text-slate-600">
        <p>
          <strong>Best:</strong> in QuickBooks Desktop choose <em>File → Utilities → Export → Lists to IIF Files</em>, tick{" "}
          <em>Customer List</em>, <em>Employee List</em> and <em>Item List</em>, and upload that one <code>.iif</code> file.
        </p>
        <p>
          <strong>Or:</strong> an Excel/CSV export of the Employee List (Employee Center → Excel) or Customer List (Customer Center →
          Excel). Jobs are rows named <em>Customer:Job</em>.
        </p>
        <p className="mt-1">
          Nothing in GradeLine is renamed or deleted: matches get their QuickBooks name filled in, new ones are added. Social Security
          numbers and pay rates are never read.
        </p>
      </div>
      <div className="flex flex-wrap gap-6">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Company (one QuickBooks file each)</legend>
          {companies.map((c, i) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input type="radio" name="companyId" value={c.id} defaultChecked={i === 0} />
              {c.name}
            </label>
          ))}
        </fieldset>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Excel/CSV list type</legend>
          {[
            ["auto", "Figure it out"],
            ["employees", "Employee list"],
            ["customers", "Customer:Job list"],
          ].map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="listType" value={value} defaultChecked={value === "auto"} />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            File (.iif, .xlsx or .csv)
            <input name="file" type="file" accept=".iif,.txt,.xlsx,.csv" className="text-sm" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="includeInactive" />
            Also bring in inactive (hidden) names
          </label>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-md bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50">
          {pending ? "Reading…" : "Preview"}
        </button>
        {state?.preview && (
          <button
            type="button"
            disabled={pending}
            onClick={() => submit("apply")}
            className="rounded-md bg-green-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            Import these
          </button>
        )}
      </div>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.applied && (
        <p className="rounded-md bg-green-50 p-3 text-sm text-green-900">
          Imported {state.fileName}: {state.applied.rosterAdded} employees added to the roster ({state.applied.rosterUpdated} updated,{" "}
          {state.applied.peopleLinked} linked to GradeLine people), {state.applied.customersAdded} customers added (
          {state.applied.customersMatched} matched), {state.applied.jobsAdded} jobs added ({state.applied.jobsMatched} matched),{" "}
          {state.applied.serviceItems} service items. New jobs have no site location yet: open each job to add it.
        </p>
      )}
      {state?.preview && <PreviewTables preview={state.preview} />}
    </form>
  );
}

function PreviewTables({ preview }: { preview: Preview }) {
  const sections: [string, Preview["employees"]][] = [
    ["Employees (roster)", preview.employees],
    ["Customers", preview.customers],
    ["Jobs", preview.jobs],
    ["Service items", preview.serviceItems],
  ];
  return (
    <div className="flex flex-col gap-4">
      {preview.problems.length > 0 && (
        <p className="text-sm text-amber-800">
          {preview.problems.length} line(s) couldn&apos;t be read: {preview.problems.slice(0, 5).map((p) => `line ${p.row}: ${p.message}`).join("; ")}
        </p>
      )}
      {sections
        .filter(([, items]) => items.length > 0)
        .map(([title, items]) => (
          <details key={title} open={items.length <= 30} className="rounded border border-slate-200">
            <summary className="cursor-pointer bg-slate-50 px-3 py-2 text-sm font-semibold">
              {title}: {items.filter((i) => i.status === "new").length} new, {items.filter((i) => i.status === "matched").length} match,{" "}
              {items.filter((i) => i.status === "already").length} already in, {items.filter((i) => i.status === "skipped").length} skipped
            </summary>
            <table className="w-full text-left text-sm">
              <tbody>
                {items.map((i) => (
                  <tr key={i.name} className="border-t border-slate-100">
                    <td className="px-3 py-1">
                      <span className={`rounded px-2 py-0.5 text-xs font-bold ${STATUS[i.status]!.className}`}>{STATUS[i.status]!.label}</span>
                    </td>
                    <td className="px-3 py-1 font-medium">{i.name}</td>
                    <td className="px-3 py-1 text-slate-500">{i.detail}</td>
                    <td className="px-3 py-1 text-slate-600">{i.match && <>→ {i.match}</>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
    </div>
  );
}

export function RosterLink({
  rosterId,
  employmentId,
  people,
}: {
  rosterId: string;
  employmentId: string | null;
  people: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(linkRoster, undefined);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="rosterId" value={rosterId} />
      <select
        name="employmentId"
        defaultValue={employmentId ?? ""}
        aria-label="GradeLine person"
        className="rounded-md border border-slate-300 px-2 py-1 text-sm"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        disabled={pending}
      >
        <option value="">Not linked</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {pending && <span className="text-xs text-slate-500">Saving…</span>}
      {state?.error && <span className="text-xs text-red-700">{state.error}</span>}
    </form>
  );
}
