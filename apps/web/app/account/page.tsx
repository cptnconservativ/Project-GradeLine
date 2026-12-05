import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "../site-header";
import { PasswordForm } from "./password-form";

/** Your own sign-in: change your password. */
export default function AccountPage() {
  return (
    <>
      <SiteHeader current="account" />
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-6">
        <h1 className="text-2xl font-bold">My account</h1>
        <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
          <Account />
        </Suspense>
      </main>
    </>
  );
}

async function Account() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const temporary = Boolean((claims?.user_metadata as { must_change_password?: boolean } | undefined)?.must_change_password);
  return (
    <section className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-600">Signed in as {claims?.email}</p>
      {temporary && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          You&apos;re using a temporary password. Pick your own to keep going.
        </p>
      )}
      <PasswordForm />
    </section>
  );
}
