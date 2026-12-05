"use client";

import { useActionState } from "react";
import { changePassword } from "./actions";

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="text-sm font-medium">
        New password
        <input name="password" type="password" autoComplete="new-password" required minLength={10} className={input} />
      </label>
      <label className="text-sm font-medium">
        Type it again
        <input name="confirm" type="password" autoComplete="new-password" required minLength={10} className={input} />
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-md bg-slate-900 px-5 py-2 font-semibold text-white disabled:opacity-50">
          {pending ? "Saving…" : "Change password"}
        </button>
        {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
        {state?.ok && <p className="text-sm text-green-800">Password changed.</p>}
      </div>
    </form>
  );
}
