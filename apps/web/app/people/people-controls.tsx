"use client";

import { useActionState, useState } from "react";
import { addCrew, addPerson, resetPassword, updateEmployment, type PeopleState } from "./actions";

export interface Person {
  employmentId: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  isOrgAdmin: boolean;
  role: string;
  crewId: string | null;
  crewName: string | null;
  laborClass: string;
  qbName: string | null;
  hiredOn: string;
  active: boolean;
  isMe: boolean;
  /** Date they agreed to the current location policy on their phone, or null. */
  policyAgreedOn: string | null;
}

type Crew = { id: string; name: string };

export const ROLES = [
  { value: "field", label: "Field", help: "Clocks in and out on the phone" },
  { value: "foreman", label: "Foreman", help: "Also clocks the crew in and fixes crew time" },
  { value: "office", label: "Office", help: "Also approves time, runs payroll, manages jobs" },
  { value: "admin", label: "Admin", help: "Also adds people and changes roles" },
] as const;

const roleLabel = (value: string) => ROLES.find((r) => r.value === value)?.label ?? value;

const input = "mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm";
const button = "rounded-md border px-2.5 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50";

function ErrorText({ state }: { state: PeopleState }) {
  return state?.error ? <p className="text-xs text-red-700">{state.error}</p> : null;
}

/** The temporary password, shown once. */
function TemporaryPassword({ password, name, email }: { password: string; name?: string; email?: string }) {
  return (
    <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-900">
      <p className="font-semibold">
        {name ? `${name} can sign in now.` : "New temporary password:"}
      </p>
      {email && <p>Email: {email}</p>}
      <p>
        Temporary password: <span className="select-all font-mono text-base font-bold">{password}</span>
      </p>
      <p className="mt-1 text-xs">
        Hand it over in person or by text. It&apos;s shown only now. They&apos;ll be asked to pick their own password the first time
        they sign in.
      </p>
    </div>
  );
}

function RoleSelect({ defaultValue }: { defaultValue: string }) {
  return (
    <select name="role" defaultValue={defaultValue} className={input}>
      {ROLES.map((r) => (
        <option key={r.value} value={r.value}>
          {r.label}: {r.help}
        </option>
      ))}
    </select>
  );
}

function CrewSelect({ crews, defaultValue }: { crews: Crew[]; defaultValue: string | null }) {
  return (
    <select name="crewId" defaultValue={defaultValue ?? ""} className={input}>
      <option value="">No crew</option>
      {crews.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

export function AddPersonForm({ companyId, crews }: { companyId: string; crews: Crew[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addPerson, undefined);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${button} border-slate-800 bg-slate-800 py-1.5 text-white`}>
        + Add a person
      </button>
    );
  }
  return (
    <div className="flex w-full flex-col gap-3 rounded-lg bg-white p-4 text-sm shadow-sm">
      <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <h3 className="text-base font-semibold sm:col-span-2 lg:col-span-4">Add a person</h3>
        <p className="-mt-2 text-xs text-slate-600 sm:col-span-2 lg:col-span-4">
          GradeLine makes their login and shows a temporary password to hand over. If they already have a login (for the other
          company), this just adds them here.
        </p>
        <input type="hidden" name="companyId" value={companyId} />
        <label>
          Full name
          <input name="fullName" required className={input} placeholder="e.g. Morgan Lee" />
        </label>
        <label>
          Email (they sign in with it)
          <input name="email" type="email" required className={input} placeholder="name@example.com" />
        </label>
        <label>
          Cell phone
          <input name="phone" type="tel" className={input} placeholder="605-555-0100" />
        </label>
        <label>
          Hire date
          <input name="hiredOn" type="date" className={input} />
        </label>
        <label className="sm:col-span-2">
          Role
          <RoleSelect defaultValue="field" />
        </label>
        <label>
          Crew
          <CrewSelect crews={crews} defaultValue={null} />
        </label>
        <label>
          Labor class
          <input name="laborClass" className={input} placeholder="e.g. Operator, Laborer" />
        </label>
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
          <button className={`${button} border-slate-800 bg-slate-800 text-white`} disabled={pending}>
            {pending ? "Adding…" : "Add person"}
          </button>
          <button type="button" onClick={() => setOpen(false)} className={`${button} border-slate-300 text-slate-700`}>
            Close
          </button>
          <ErrorText state={state} />
        </div>
      </form>
      {state?.ok &&
        (state.temporaryPassword ? (
          <TemporaryPassword password={state.temporaryPassword} name={state.name} email={state.email} />
        ) : (
          <p className="rounded-md border border-green-300 bg-green-50 p-3 text-green-900">
            {state.email} already had a GradeLine login. They&apos;re added here and sign in with the password they already use.
          </p>
        ))}
    </div>
  );
}

export function AddCrewForm({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addCrew, undefined);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${button} border-slate-300 bg-white py-1.5 text-slate-700`}>
        + Add a crew
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 rounded-lg bg-white p-3 text-sm shadow-sm">
      <input type="hidden" name="companyId" value={companyId} />
      <label>
        Crew name
        <input name="name" required className={input} placeholder="e.g. Pipe crew 2" />
      </label>
      <button className={`${button} border-slate-800 bg-slate-800 text-white`} disabled={pending}>
        Add crew
      </button>
      <button type="button" onClick={() => setOpen(false)} className={`${button} border-slate-300 text-slate-700`}>
        Close
      </button>
      {state?.ok && <span className="text-xs text-green-800">Added.</span>}
      <ErrorText state={state} />
    </form>
  );
}

export function PersonRow({ person, crews, canAdmin }: { person: Person; crews: Crew[]; canAdmin: boolean }) {
  const [mode, setMode] = useState<"none" | "edit" | "reset">("none");
  const closeOnSuccess =
    (fn: typeof updateEmployment) =>
    async (prev: PeopleState, formData: FormData): Promise<PeopleState> => {
      const result = await fn(prev, formData);
      if (result?.ok) setMode("none");
      return result;
    };
  const [editState, edit, editing] = useActionState(closeOnSuccess(updateEmployment), undefined);
  const [resetState, reset, resetting] = useActionState(resetPassword, undefined);

  return (
    <>
      <tr className={person.active ? "" : "bg-slate-50 text-slate-500"}>
        <td className="px-4 py-2 font-medium">
          {person.name}
          {person.isMe && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}
          {person.isOrgAdmin && <div className="text-xs font-normal text-slate-500">Owner: sees both companies</div>}
          {!person.active && <div className="text-xs font-semibold text-red-700">Switched off</div>}
        </td>
        <td className="px-4 py-2">
          {person.email}
          {person.phone && <div className="text-xs text-slate-500">{person.phone}</div>}
          {person.policyAgreedOn ? (
            <div className="text-xs text-slate-500">Location policy agreed {person.policyAgreedOn}</div>
          ) : (
            <div className="text-xs text-amber-800">Location policy: not yet</div>
          )}
        </td>
        <td className="px-4 py-2">{roleLabel(person.role)}</td>
        <td className="px-4 py-2">{person.crewName}</td>
        <td className="px-4 py-2">{person.laborClass}</td>
        <td className="px-4 py-2">{person.qbName ?? <span className="text-xs text-amber-800">Not linked</span>}</td>
        <td className="px-4 py-2 text-right">
          {canAdmin && (
            <span className="flex justify-end gap-1">
              <button
                type="button"
                className={`${button} border-slate-300 text-slate-700`}
                onClick={() => setMode(mode === "edit" ? "none" : "edit")}
              >
                Edit
              </button>
              {!person.isMe && (
                <button
                  type="button"
                  className={`${button} border-slate-300 text-slate-700`}
                  onClick={() => setMode(mode === "reset" ? "none" : "reset")}
                >
                  Reset password
                </button>
              )}
            </span>
          )}
        </td>
      </tr>
      {mode === "edit" && (
        <tr>
          <td colSpan={7} className="bg-slate-100 px-4 py-3">
            <form action={edit} className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <input type="hidden" name="employmentId" value={person.employmentId} />
              <input type="hidden" name="userId" value={person.userId} />
              <input type="hidden" name="oldEmail" value={person.email} />
              {!person.isMe && (
                <>
                  <label>
                    Full name
                    <input name="fullName" defaultValue={person.name} required className={input} />
                  </label>
                  <label>
                    Sign-in email
                    <input name="email" type="email" defaultValue={person.email} required className={input} />
                  </label>
                  <label>
                    Cell phone
                    <input name="phone" type="tel" defaultValue={person.phone} className={input} />
                  </label>
                </>
              )}
              <label>
                Hire date
                <input name="hiredOn" type="date" defaultValue={person.hiredOn} className={input} />
              </label>
              {person.isMe ? (
                <input type="hidden" name="role" value={person.role} />
              ) : (
                <label className="sm:col-span-2">
                  Role
                  <RoleSelect defaultValue={person.role} />
                </label>
              )}
              <label>
                Crew
                <CrewSelect crews={crews} defaultValue={person.crewId} />
              </label>
              <label>
                Labor class
                <input name="laborClass" defaultValue={person.laborClass} className={input} />
              </label>
              {person.isMe ? (
                <>
                  <input type="hidden" name="active" value="on" />
                  <p className="text-xs text-slate-600 sm:col-span-2">
                    Your own role and sign-in can only be changed by another admin. Change your password under My account.
                  </p>
                </>
              ) : (
                <label className="flex items-center gap-2 sm:col-span-2">
                  <input type="checkbox" name="active" defaultChecked={person.active} className="h-4 w-4" />
                  Works here (untick when they leave: they can&apos;t sign in, their time stays)
                </label>
              )}
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
                <button className={`${button} border-slate-800 bg-slate-800 text-white`} disabled={editing}>
                  {editing ? "Saving…" : "Save"}
                </button>
                <button type="button" onClick={() => setMode("none")} className={`${button} border-slate-300 text-slate-700`}>
                  Cancel
                </button>
                <ErrorText state={editState} />
              </div>
            </form>
          </td>
        </tr>
      )}
      {mode === "reset" && (
        <tr>
          <td colSpan={7} className="bg-amber-50 px-4 py-3 text-sm">
            {resetState?.temporaryPassword ? (
              <TemporaryPassword password={resetState.temporaryPassword} />
            ) : (
              <form action={reset} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="userId" value={person.userId} />
                <span>
                  Give {person.name} a new temporary password? Their old password stops working, and they&apos;ll pick a new one
                  when they sign in.
                </span>
                <button className={`${button} border-amber-700 bg-amber-700 text-white`} disabled={resetting}>
                  {resetting ? "Resetting…" : "Reset password"}
                </button>
                <button type="button" onClick={() => setMode("none")} className={`${button} border-slate-300 text-slate-700`}>
                  Cancel
                </button>
                <ErrorText state={resetState} />
              </form>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
