"use client";

import { useActionState } from "react";
import { deleteImport, saveMatch } from "../actions";

/** "Buildertrend name X is GradeLine record Y." */
export function MatchForm({
  companyId,
  kind,
  sourceName,
  options,
}: {
  companyId: string;
  kind: "employee" | "job" | "cost_code";
  sourceName: string;
  options: { id: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(saveMatch, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="sourceName" value={sourceName} />
      <select
        name="targetId"
        defaultValue=""
        aria-label={`Match ${sourceName}`}
        className="max-w-xs rounded border border-slate-300 bg-white px-2 py-1 text-sm"
      >
        <option value="" disabled>
          Pick…
        </option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
        disabled={pending}
      >
        {pending ? "Saving…" : "Match"}
      </button>
      {state?.error && <span className="text-xs text-red-700">{state.error}</span>}
    </form>
  );
}

export function DeleteImportButton({ batchId, rows }: { batchId: string; rows: number }) {
  return (
    <form
      action={deleteImport}
      onSubmit={(event) => {
        if (!window.confirm(`Remove this import and its ${rows} rows? You can import the file again later.`)) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="batchId" value={batchId} />
      <button className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700">
        Undo this import
      </button>
    </form>
  );
}
