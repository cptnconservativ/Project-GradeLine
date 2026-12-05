import Link from "next/link";
import { signOut } from "./login/actions";

/** Top bar on every signed-in page: app name, main links and Sign out. */
export function SiteHeader({ current }: { current: "dashboard" | "timesheets" | "payroll" | "jobs" | "schedule" | "people" | "imports" | "account" }) {
  const link = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${
        active ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <header className="flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3">
      <span className="text-lg font-bold">GradeLine</span>
      <nav className="flex gap-1">
        {link("/", "Dashboard", current === "dashboard")}
        {link("/timesheets", "Timesheets", current === "timesheets")}
        {link("/payroll", "Payroll", current === "payroll")}
        {link("/jobs", "Jobs", current === "jobs")}
        {link("/schedule", "Schedule", current === "schedule")}
        {link("/people", "People", current === "people")}
        {link("/imports", "Imports", current === "imports")}
      </nav>
      <Link
        href="/account"
        className={`ml-auto text-sm ${current === "account" ? "font-semibold text-slate-900" : "text-slate-600 hover:underline"}`}
      >
        My account
      </Link>
      <form action={signOut}>
        <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">Sign out</button>
      </form>
    </header>
  );
}
