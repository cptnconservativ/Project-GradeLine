"use client";

import { createContext, useActionState, useContext, useState } from "react";
import type { ShiftOptions } from "@/lib/timesheets";
import {
  addShift,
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

const input = "mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm";

/** The company's people, jobs, tasks and machines, shared by every form on the page. */
const OptionsContext = createContext<ShiftOptions | null>(null);

export function ShiftOptionsProvider({ options, children }: { options: ShiftOptions | null; children: React.ReactNode }) {
  return <OptionsContext.Provider value={options}>{children}</OptionsContext.Provider>;
}

/** Job, task and machine pickers. Only this company's are offered. */
function WorkPickers({
  jobId,
  costCodeId,
  equipmentId,
}: {
  jobId?: string | null;
  costCodeId?: string | null;
  equipmentId?: string | null;
}) {
  const options = useContext(OptionsContext);
  if (!options) return null;
  return (
    <>
      <label>
        Job
        <select name="jobId" defaultValue={jobId ?? ""} required className={input}>
          <option value="" disabled>
            Pick a job…
          </option>
          {options.jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Task (cost code)
        <select name="costCodeId" defaultValue={costCodeId ?? ""} className={input}>
          <option value="">No task</option>
          {options.costCodes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {options.equipment.length > 0 && (
        <label>
          Machine
          <select name="equipmentId" defaultValue={equipmentId ?? ""} className={input}>
            <option value="">No machine</option>
            {options.equipment.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

/**
 * "Add a missing shift": for someone who forgot to clock in at all. The shift
 * is marked as added by the office and waits for approval.
 */
export function AddShiftForm({ companyId, timeZone, defaultDate }: { companyId: string; timeZone: string; defaultDate: string }) {
  const options = useContext(OptionsContext);
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addShift, undefined);
  if (!options) return null;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${button} border-slate-800 text-slate-800`}>
        + Add a missing shift
      </button>
    );
  }
  return (
    <form action={action} className="grid w-full gap-3 rounded-lg bg-white p-4 text-sm shadow-sm sm:grid-cols-2 lg:grid-cols-4">
      <h2 className="text-base font-semibold sm:col-span-2 lg:col-span-4">Add a missing shift</h2>
      <p className="-mt-2 text-xs text-slate-600 sm:col-span-2 lg:col-span-4">
        For someone who didn&apos;t clock in at all. The shift is marked &ldquo;Added by the office&rdquo; and waits for approval.
        If the end time is earlier than the start, it ran past midnight.
      </p>
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="timeZone" value={timeZone} />
      <label>
        Person
        <select name="employmentId" required defaultValue="" className={input}>
          <option value="" disabled>
            Pick a person…
          </option>
          {options.people.map((p) => (
            <option key={p.employmentId} value={p.employmentId}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Date
        <input type="date" name="date" required defaultValue={defaultDate} className={input} />
      </label>
      <label>
        Start
        <input type="time" name="start" required defaultValue="07:00" className={input} />
      </label>
      <label>
        End
        <input type="time" name="end" required defaultValue="15:30" className={input} />
      </label>
      <WorkPickers />
      <label>
        Unpaid break (minutes)
        <input type="number" name="breakMinutes" min={0} step={1} defaultValue={30} className={input} />
      </label>
      <label className="sm:col-span-2 lg:col-span-3">
        Reason (kept with the shift)
        <input name="reason" required className={input} placeholder="e.g. Phone was dead; foreman confirmed 7:00 to 3:30" />
      </label>
      <div className="flex items-end gap-2">
        <button className={`${button} border-slate-800 bg-slate-800 text-white`} disabled={pending}>
          {pending ? "Adding…" : "Add shift"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={`${button} border-slate-300 text-slate-700`}>
          Cancel
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <ErrorText state={state} />
      </div>
    </form>
  );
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
  jobId,
  costCodeId,
  equipmentId,
}: {
  entryId: string;
  status: string;
  timeZone: string;
  clockInLocal: string;
  clockOutLocal: string;
  breakMinutes: number;
  jobId: string | null;
  costCodeId: string | null;
  equipmentId: string | null;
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
              className={input}
            />
          </label>
          <label>
            Clock out (blank = still on the clock)
            <input
              type="datetime-local"
              name="clockOut"
              defaultValue={clockOutLocal}
              className={input}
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
              className={input}
            />
          </label>
          <WorkPickers jobId={jobId} costCodeId={costCodeId} equipmentId={equipmentId} />
          <label>
            Reason (kept with the entry)
            <input
              name="reason"
              required
              className={input}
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
