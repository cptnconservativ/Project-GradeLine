"use client";

import { useActionState } from "react";
import { exportPayroll, setQbName, undoExport, type PayrollActionState } from "./actions";

function Message({ state }: { state: PayrollActionState }) {
  if (state?.error) return <p className="text-sm text-red-700">{state.error}</p>;
  if (state?.ok) return <p className="text-sm text-green-700">{state.ok}</p>;
  return null;
}

export function ExportButton({ companyId, week, disabled, label }: { companyId: string; week: string; disabled: boolean; label: string }) {
  const [state, action, pending] = useActionState(exportPayroll, undefined);
  return (
    <form
      action={action}
      className="flex flex-col items-end gap-1"
      onSubmit={(e) => {
        if (!window.confirm("Export this time to payroll? These shifts will be locked until you undo the export.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="week" value={week} />
      <button
        disabled={disabled || pending}
        className="rounded-md bg-green-700 px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
      >
        {pending ? "Exporting…" : label}
      </button>
      <Message state={state} />
    </form>
  );
}

export function UndoExportButton({ exportId }: { exportId: string }) {
  const [state, action, pending] = useActionState(undoExport, undefined);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (
          !window.confirm(
            "Undo this export? Only do this if the file was NOT imported into QuickBooks, or you removed that time in QuickBooks. Otherwise the hours could be paid twice.",
          )
        )
          e.preventDefault();
      }}
    >
      <input type="hidden" name="exportId" value={exportId} />
      <button disabled={pending} className="text-xs text-red-700 underline">
        {pending ? "Undoing…" : "Undo export"}
      </button>
      <Message state={state} />
    </form>
  );
}

export function QbNameForm({
  kind,
  id,
  defaultName,
  suggestions,
}: {
  kind: "employee" | "job" | "service_item";
  id: string;
  defaultName: string;
  suggestions: string[];
}) {
  const [state, action, pending] = useActionState(setQbName, undefined);
  const listId = `qb-${kind}-${id}`;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input
        name="qbName"
        defaultValue={defaultName}
        list={suggestions.length ? listId : undefined}
        aria-label="QuickBooks name"
        className="w-80 rounded-md border border-slate-300 px-2 py-1 text-sm"
      />
      {suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      <button disabled={pending} className="rounded-md bg-slate-900 px-3 py-1 text-sm font-semibold text-white">
        {pending ? "Saving…" : "Save"}
      </button>
      <Message state={state} />
    </form>
  );
}
