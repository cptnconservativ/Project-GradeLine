"use client";

import { useActionState, useState, type ReactNode } from "react";
import {
  logLostDay,
  saveActivity,
  saveCrashData,
  saveScheduleSettings,
  updateProgress,
  type ScheduleState,
} from "./actions";

/** Schedule forms that need the browser (open/close, messages). */

const input = "mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm";

export interface ActivityFormValues {
  id?: string;
  title: string;
  phase: string | null;
  assignedTo: string | null;
  duration: number;
  predecessorText: string;
  notBefore: string | null;
  optimistic: number | null;
  pessimistic: number | null;
  percent: number;
  actualStart: string | null;
  actualFinish: string | null;
  notes: string | null;
}

function useScheduleAction(
  action: (prev: ScheduleState, formData: FormData) => Promise<ScheduleState>,
  onOk?: () => void,
) {
  return useActionState(async (prev: ScheduleState, formData: FormData) => {
    const result = await action(prev, formData);
    if (result?.ok) onOk?.();
    return result;
  }, undefined);
}

/** Add an activity, or edit one ("Edit" opens the same form filled in). */
export function ActivityForm({
  jobId,
  companyId,
  values,
  label,
  rows,
}: {
  jobId: string;
  companyId: string;
  values?: ActivityFormValues;
  label: string;
  rows: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useScheduleAction(saveActivity, () => setOpen(false));
  const v = values;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={v ? "text-xs text-blue-700 underline" : "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"}
      >
        {label}
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-left text-sm">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="companyId" value={companyId} />
      {v?.id && <input type="hidden" name="itemId" value={v.id} />}
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col text-xs">
          Activity
          <input name="title" required defaultValue={v?.title} className={`${input} w-72`} placeholder="e.g. Storm sewer: MH 1 to MH 3" />
        </label>
        <label className="flex flex-col text-xs">
          Work days
          <input name="duration" type="number" min={0} required defaultValue={v?.duration ?? 1} className={`${input} w-20`} />
        </label>
        <label className="flex flex-col text-xs" title="Row numbers this waits for. 3 = starts after row 3 finishes. 3SS = starts when row 3 starts. 3FS+2 = 2 days after. 3FF = finishes when row 3 finishes.">
          Waits for (rows)
          <input name="predecessors" defaultValue={v?.predecessorText} className={`${input} w-36 font-mono`} placeholder={`e.g. ${Math.max(1, rows)} or ${Math.max(1, rows)}SS+2`} />
        </label>
        <label className="flex flex-col text-xs" title="Optional: the activity can't start before this date (permit, material delivery, plant opening).">
          Not before
          <input name="notBefore" type="date" defaultValue={v?.notBefore ?? ""} className={input} />
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col text-xs">
          Phase
          <input name="phase" defaultValue={v?.phase ?? ""} className={`${input} w-32`} placeholder="Underground" />
        </label>
        <label className="flex flex-col text-xs">
          Crew / sub
          <input name="assignedTo" defaultValue={v?.assignedTo ?? ""} className={`${input} w-44`} />
        </label>
        <label className="flex flex-col text-xs" title="PERT: fewest work days if everything goes right">
          Best case (days)
          <input name="optimistic" type="number" min={0} defaultValue={v?.optimistic ?? ""} className={`${input} w-24`} />
        </label>
        <label className="flex flex-col text-xs" title="PERT: most work days if things go wrong (weather, rock, water, late materials)">
          Worst case (days)
          <input name="pessimistic" type="number" min={0} defaultValue={v?.pessimistic ?? ""} className={`${input} w-24`} />
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col text-xs">
          Done
          <select name="percent" defaultValue={String(roundTo25(v?.percent ?? 0))} className={input}>
            {[0, 25, 50, 75, 100].map((p) => (
              <option key={p} value={p}>
                {p}%
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-xs">
          Actually started
          <input name="actualStart" type="date" defaultValue={v?.actualStart ?? ""} className={input} />
        </label>
        <label className="flex flex-col text-xs">
          Actually finished
          <input name="actualFinish" type="date" defaultValue={v?.actualFinish ?? ""} className={input} />
        </label>
        <label className="flex flex-1 flex-col text-xs">
          Notes
          <input name="notes" defaultValue={v?.notes ?? ""} className={`${input} min-w-48`} />
        </label>
      </div>
      <p className="text-xs text-slate-500">
        &quot;Waits for&quot;: <b>3</b> starts after row 3 finishes · <b>3SS</b> starts when 3 starts · <b>3FF</b> finishes when 3 finishes ·{" "}
        <b>3FS+2</b> two work days after · <b>3FS-1</b> one day of overlap. Separate several with commas.
      </p>
      <div className="flex items-center gap-2">
        <button className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-2 py-1.5 text-slate-600 underline">
          Cancel
        </button>
        {state?.error && <p className="text-xs text-red-700">{state.error}</p>}
      </div>
    </form>
  );
}

function roundTo25(value: number) {
  return Math.round(value / 25) * 25;
}

/** % done dropdown that saves as soon as it changes. */
export function ProgressSelect({ itemId, percent }: { itemId: string; percent: number }) {
  return (
    <form action={updateProgress}>
      <input type="hidden" name="itemId" value={itemId} />
      <select
        name="percent"
        defaultValue={String(roundTo25(percent))}
        aria-label="Percent done"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded border border-slate-300 px-1 py-0.5 text-xs"
      >
        {[0, 25, 50, 75, 100].map((p) => (
          <option key={p} value={p}>
            {p}%
          </option>
        ))}
      </select>
    </form>
  );
}

/** Log a rain / lost day on this job. */
export function LostDayForm({ jobId, companyId, today }: { jobId: string; companyId: string; today: string }) {
  const [state, action, pending] = useScheduleAction(logLostDay);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="companyId" value={companyId} />
      <label className="flex flex-col text-xs">
        Day lost
        <input type="date" name="day" defaultValue={today} required className={input} />
      </label>
      <label className="flex flex-col text-xs">
        Why
        <select name="reason" className={input} defaultValue="Rain">
          {["Rain", "Snow", "Frozen ground", "Mud / too wet", "Wind", "Extreme cold", "Other"].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <button className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white" disabled={pending}>
        Log lost day
      </button>
      {state?.error && <p className="w-full text-xs text-red-700">{state.error}</p>}
    </form>
  );
}

/** Office: work week, schedule start and required finish. */
export function ScheduleSettingsForm({
  jobId,
  workDays,
  companyLabel,
  scheduleStart,
  finishBy,
  choices,
}: {
  jobId: string;
  workDays: number | null;
  companyLabel: string;
  scheduleStart: string | null;
  finishBy: string | null;
  choices: readonly { value: number; label: string }[];
}) {
  const [state, action, pending] = useScheduleAction(saveScheduleSettings);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3 text-sm">
      <input type="hidden" name="jobId" value={jobId} />
      <label className="flex flex-col text-xs">
        Work week
        <select name="workDays" defaultValue={workDays === null ? "company" : String(workDays)} className={input}>
          <option value="company">Company default ({companyLabel})</option>
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col text-xs">
        Job starts
        <input type="date" name="scheduleStart" defaultValue={scheduleStart ?? ""} className={input} />
      </label>
      <label className="flex flex-col text-xs">
        Required finish (contract)
        <input type="date" name="finishBy" defaultValue={finishBy ?? ""} className={input} />
      </label>
      <button className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white" disabled={pending}>
        Save settings
      </button>
      {state?.error && <p className="w-full text-xs text-red-700">{state.error}</p>}
      {state?.ok && <p className="text-xs text-green-800">Saved.</p>}
    </form>
  );
}

/** Office: shortest duration and cost per day saved, for every activity. */
export function CrashDataForm({
  companyId,
  rows,
}: {
  companyId: string;
  rows: { id: string; row: number; title: string; duration: number; critical: boolean; crashDays: number | null; costPerDay: number | null; started: boolean }[];
}) {
  const [state, action, pending] = useScheduleAction(saveCrashData);
  return (
    <form action={action}>
      <input type="hidden" name="companyId" value={companyId} />
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-600">
          <tr>
            <th className="px-3 py-2 font-medium">#</th>
            <th className="px-3 py-2 font-medium">Activity</th>
            <th className="px-3 py-2 font-medium">Planned days</th>
            <th className="px-3 py-2 font-medium">Shortest possible</th>
            <th className="px-3 py-2 font-medium">Extra cost per day saved</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id} className={r.started ? "text-slate-400" : ""}>
              <td className="px-3 py-1.5">{r.row}</td>
              <td className={`px-3 py-1.5 ${r.critical ? "font-semibold text-red-700" : ""}`}>
                {r.title}
                {r.started && <span className="ml-1 text-xs">(started: can&apos;t be crashed)</span>}
                <input type="hidden" name="itemId" value={r.id} />
                <input type="hidden" name={`duration_${r.id}`} value={r.duration} />
              </td>
              <td className="px-3 py-1.5 font-mono">{r.duration}</td>
              <td className="px-3 py-1.5">
                <input name={`crashDays_${r.id}`} type="number" min={0} max={r.duration} defaultValue={r.crashDays ?? ""} disabled={r.started && r.crashDays === null} className={`${input} w-20`} aria-label={`Shortest days for ${r.title}`} />
              </td>
              <td className="px-3 py-1.5">
                $<input name={`cost_${r.id}`} inputMode="decimal" defaultValue={r.costPerDay ?? ""} disabled={r.started && r.costPerDay === null} className={`${input} ml-1 w-28`} aria-label={`Cost per day for ${r.title}`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-3 p-3">
        <button className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white" disabled={pending}>
          {pending ? "Saving…" : "Save crash data"}
        </button>
        {state?.error && <p className="text-xs text-red-700">{state.error}</p>}
        {state?.message && <p className="text-xs text-green-800">{state.message}</p>}
        <span className="text-xs text-slate-500">Leave both blank for activities that can&apos;t be shortened.</span>
      </div>
    </form>
  );
}

/** Button that asks first. */
export function ConfirmSubmit({ message, children, className }: { message: string; children: ReactNode; className?: string }) {
  return (
    <button
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
