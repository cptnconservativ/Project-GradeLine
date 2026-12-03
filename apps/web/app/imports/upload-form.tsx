"use client";

import { startTransition, useActionState } from "react";
import { uploadImport } from "./actions";

/**
 * Upload a Buildertrend export. If the columns can't all be matched
 * automatically (or the person asks), it shows a column picker and keeps the
 * chosen file, so they just press Import again.
 */
export function UploadForm({ companies }: { companies: { id: string; short_name: string; name: string }[] }) {
  const [state, action, pending] = useActionState(uploadImport, undefined);

  return (
    <form
      className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-sm"
      // Submitting by hand (instead of action=) keeps the chosen file in the
      // form when we come back to ask about columns.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => action(formData));
      }}
    >
      <h2 className="text-lg font-semibold">Import a Buildertrend export</h2>

      <div className="flex flex-wrap gap-6">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Company</legend>
          {companies.map((c, i) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input type="radio" name="companyId" value={c.id} defaultChecked={i === 0} />
              {c.name}
            </label>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">What is it?</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="kind" value="bt_time" defaultChecked />
            Time clock (shifts)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="kind" value="bt_schedule" />
            Schedule (list view)
          </label>
        </fieldset>

        <label className="flex flex-col gap-1 text-sm font-medium">
          File (.xlsx or .csv)
          <input
            type="file"
            name="file"
            required
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-white"
          />
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="chooseColumns" />
        Let me check which column is which before importing
      </label>

      {state?.columns && (
        <div className="rounded-md bg-amber-50 p-4">
          <p className="mb-3 text-sm font-medium text-amber-900">{state.columnsReason}</p>
          <input type="hidden" name="columnsSubmitted" value="1" />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {state.columns.fields.map((field) => (
              <label key={field.key} className="flex flex-col text-xs font-medium text-slate-700">
                {field.label}
                {field.required && <span className="text-red-700"> (required)</span>}
                <select
                  name={`col_${field.key}`}
                  defaultValue={field.column === null ? "" : String(field.column)}
                  className="mt-0.5 rounded border border-slate-300 bg-white px-2 py-1 text-sm font-normal"
                >
                  <option value="">Not in this file</option>
                  {state.columns!.headers.map((header, index) => (
                    <option key={index} value={index}>
                      Column {String.fromCharCode(65 + (index % 26))}
                      {index >= 26 ? Math.floor(index / 26) : ""}: {header || "(no heading)"}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}

      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}

      <div>
        <button
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          disabled={pending}
        >
          {pending ? "Importing…" : "Import"}
        </button>
      </div>
      <p className="text-xs text-slate-500">
        In Buildertrend, filter the Time Clock shifts (or the Schedule list view) to the dates you want and export to
        Excel. Importing an overlapping week again is safe: shifts already imported are skipped.
      </p>
    </form>
  );
}
