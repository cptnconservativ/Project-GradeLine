"use client";

import { useActionState } from "react";
import { addHoliday } from "./actions";

/** Print the look-ahead (the page has print styles). */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm print:hidden">
      Print
    </button>
  );
}

export function HolidayForm({ companies }: { companies: { id: string; short_name: string }[] }) {
  const [state, action, pending] = useActionState(addHoliday, undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3 text-sm">
      <label className="flex flex-col text-xs">
        Day
        <input type="date" name="day" required className="mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm" />
      </label>
      <label className="flex flex-col text-xs">
        Holiday
        <input name="name" required placeholder="e.g. Christmas Eve" className="mt-0.5 w-48 rounded border border-slate-300 px-2 py-1 text-sm" />
      </label>
      {companies.map((c) => (
        <label key={c.id} className="flex items-center gap-1 text-xs">
          <input type="checkbox" name="companyId" value={c.id} defaultChecked /> {c.short_name}
        </label>
      ))}
      <button className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white" disabled={pending}>
        Add holiday
      </button>
      {state?.error && <p className="w-full text-xs text-red-700">{state.error}</p>}
    </form>
  );
}
