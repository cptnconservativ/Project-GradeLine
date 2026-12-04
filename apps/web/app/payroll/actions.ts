"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { loadPayroll, payrollFiles } from "@/lib/payroll";
import { parseWeek } from "@/lib/timesheets";
import { createClient } from "@/lib/supabase/server";

/**
 * Payroll export actions. Everything is recalculated on the server from the
 * database at the moment of export; nothing from the page is trusted. The
 * database (record_payroll_export) refuses anyone who isn't office staff and
 * any shift that is no longer approved.
 */

export type PayrollActionState = { error?: string; ok?: string } | undefined;

export async function exportPayroll(_prev: PayrollActionState, formData: FormData): Promise<PayrollActionState> {
  const companyId = String(formData.get("companyId") ?? "");
  const week = parseWeek(String(formData.get("week") ?? ""));
  if (!companyId || !week) return { error: "Pick a company and week." };

  const supabase = await createClient();
  const view = await loadPayroll(supabase, { companyId, week });
  if ("error" in view) return { error: view.error };
  const { sheet, plan } = view;
  if (sheet.company.id !== companyId || sheet.weekStart !== week) return { error: "Reload the page and try again." };
  if (!plan.canExport) {
    return {
      error: plan.missing.some((m) => m.blocking)
        ? "Fill in the missing QuickBooks names first."
        : "Nobody is ready to export this week.",
    };
  }

  const files = payrollFiles(sheet, plan);
  const { data, error } = await supabase.rpc("record_payroll_export", {
    p_company_id: companyId,
    p_week_start: week,
    p_lines: plan.exportLines,
    p_iif: files.iif,
    p_csv: files.csv,
  });
  if (error) return { error: error.message };

  redirect(`/payroll?company=${companyId}&week=${week}&done=${data as string}`);
}

export async function undoExport(_prev: PayrollActionState, formData: FormData): Promise<PayrollActionState> {
  const exportId = String(formData.get("exportId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_payroll_export", { p_export_id: exportId });
  if (error) return { error: error.message };
  refresh();
  return { ok: "Export undone. Those shifts are approved again and can be fixed and re-exported." };
}

/** Saves the exact QuickBooks name for an employee, job or cost code. */
export async function setQbName(_prev: PayrollActionState, formData: FormData): Promise<PayrollActionState> {
  const kind = String(formData.get("kind") ?? "");
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("qbName") ?? "").trim();
  if (!name) return { error: "Type the name exactly as it is in QuickBooks." };
  if (name.length > 159) return { error: "That name is too long for QuickBooks." };

  const supabase = await createClient();
  let error: { message: string } | null = null;
  let changed = 1;
  if (kind === "employee") {
    ({ error } = await supabase.rpc("set_employee_qb_name", { p_employment_id: id, p_qb_name: name }));
  } else if (kind === "job" || kind === "service_item") {
    const result =
      kind === "job"
        ? await supabase.from("jobs").update({ qb_customer_job: name }).eq("id", id).select("id")
        : await supabase.from("cost_codes").update({ qb_service_item: name }).eq("id", id).select("id");
    error = result.error;
    changed = result.data?.length ?? 0;
  } else {
    return { error: "Unknown item." };
  }
  if (error) return { error: error.message };
  if (changed === 0) return { error: "Only office staff can change this." };
  refresh();
  return { ok: "Saved." };
}
