"use client";

import { useActionState, useState } from "react";
import {
  approveEntries,
  rejectEntry,
  unapproveEntry,
  updateEntry,
  type ActionState,
} from "./actions";

/**
 * Buttons on the timesheet: approve, send back, edit. Each shows the
 * database's answer (or a plain-language error) right next to it.
 */

const button =
  "rounded-md border px-2.5 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50";

function ErrorText({ state }: { state: ActionState }) {
  return state?.error ? <p className="mt-1 text-xs text-red-700">{state.error}</p> : null;
}

/** "Approve all" for one employee's finished entries this week. */
export function ApproveAllButton({ entryIds }: { entryIds: string[] }) {
  const [state, action, pending] = useActionState(approveEntries, undefined);
  return (
    <form action={action}>
      {entryIds.map((id) => (
        <input key={id} type="hidden" name="entryId" value={id} />
      ))}
      <button
        className={`${button} border-green-700 bg-green-700 text-white`}
        disabled={pending || entryIds.length === 0}
      >
        {pending ? "Approving…" : `Approve ${entryIds.length} finished`}
      </button>
      <ErrorText state={state} />
    </form>
  );
}

export function EntryActions({
  entryId,
  status,
  timeZone,
  clockInLocal,
  clockOutLocal,
  breakMinutes,
}: {
  entryId: string;
  status: string;
  timeZone: string;
  clockInLocal: string;
  clockOutLocal: string;
  breakMinutes: number;
}) {
  const [mode, setMode] = useState<"none" | "reject" | "edit">("none");
  const [approveState, approve, approving] = useActionState(approveEntries, undefined);
  const [unapproveState, unapprove, unapproving] = useActionState(unapproveEntry, undefined);
  // Close the reject/edit form once the change is saved.
  const closeOnSuccess =
    (fn: typeof rejectEntry) =>
    async (prev: ActionState, formData: FormData): Promise<ActionState> => {
      const result = await fn(prev, formData);
      if (result?.ok) setMode("none");
      return result;
    };
  const [rejectState, reject, rejecting] = useActionState(closeOnSuccess(rejectEntry), undefined);
  const [editState, edit, editing] = useActionState(closeOnSuccess(updateEntry), undefined);

  if (status === "exported") return <span className="text-xs text-slate-500">Locked</span>;

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-1">
        {(status === "submitted" || status === "rejected") && (
          <form action={approve}>
            <input type="hidden" name="entryId" value={entryId} />
            <button className={`${button} border-green-700 text-green-800`} disabled={approving}>
              Approve
            </button>
          </form>
        )}
        {status === "approved" && (
          <form action={unapprove}>
            <input type="hidden" name="entryId" value={entryId} />
            <button className={`${button} border-slate-300 text-slate-700`} disabled={unapproving}>
              Unapprove
            </button>
          </form>
        )}
        {(status === "submitted" || status === "approved") && (
          <button
            type="button"
            className={`${button} border-amber-600 text-amber-800`}
            onClick={() => setMode(mode === "reject" ? "none" : "reject")}
          >
            Send back
          </button>
        )}
        <button
          type="button"
          className={`${button} border-slate-300 text-slate-700`}
          onClick={() => setMode(mode === "edit" ? "none" : "edit")}
        >
          Edit
        </button>
      </div>
      <ErrorText state={approveState} />
      <ErrorText state={unapproveState} />

      {mode === "reject" && (
        <form action={reject} className="flex w-72 flex-col gap-1 rounded-md bg-amber-50 p-2">
          <input type="hidden" name="entryId" value={entryId} />
          <label className="text-xs font-medium text-amber-900">
            Why? The employee sees this on their phone.
            <input
              name="note"
              required
              className="mt-1 w-full rounded border border-amber-300 bg-white px-2 py-1 text-sm"
              placeholder="e.g. Wrong job: this was Lot 14"
            />
          </label>
          <button className={`${button} self-end border-amber-700 bg-amber-700 text-white`} disabled={rejecting}>
            Send back
          </button>
          <ErrorText state={rejectState} />
        </form>
      )}

      {mode === "edit" && (
        <form action={edit} className="flex w-72 flex-col gap-1 rounded-md bg-slate-100 p-2 text-xs">
          <input type="hidden" name="entryId" value={entryId} />
          <input type="hidden" name="timeZone" value={timeZone} />
          <label>
            Clock in
            <input
              type="datetime-local"
              name="clockIn"
              defaultValue={clockInLocal}
              required
              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
            />
          </label>
          <label>
            Clock out (blank = still on the clock)
            <input
              type="datetime-local"
              name="clockOut"
              defaultValue={clockOutLocal}
              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
            />
          </label>
          <label>
            Unpaid break (minutes)
            <input
              type="number"
              name="breakMinutes"
              min={0}
              step={1}
              defaultValue={breakMinutes}
              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
            />
          </label>
          <label>
            Reason (kept with the entry)
            <input
              name="reason"
              required
              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              placeholder="e.g. Forgot to clock out; foreman confirmed 5:30"
            />
          </label>
          <button className={`${button} self-end border-slate-800 bg-slate-800 text-white`} disabled={editing}>
            Save change
          </button>
          <ErrorText state={editState} />
        </form>
      )}
    </div>
  );
}
