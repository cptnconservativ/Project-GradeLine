"use server";

import { refresh } from "next/cache";
import { applyQbLists, MAX_QB_FILE_BYTES, previewQbLists, readQbFile, type QbApplyResult, type QbPreview } from "@/lib/qb-import";
import { createClient } from "@/lib/supabase/server";

export type QbImportState =
  | { error?: string; preview?: QbPreview; applied?: QbApplyResult; fileName?: string }
  | undefined;

/** Preview (mode=preview) or import (mode=apply) a QuickBooks list file. Both read the file fresh. */
export async function qbImport(_prev: QbImportState, formData: FormData): Promise<QbImportState> {
  const companyId = String(formData.get("companyId") ?? "");
  const mode = formData.get("mode") === "apply" ? "apply" : "preview";
  const listType = String(formData.get("listType") ?? "auto") as "auto" | "employees" | "customers";
  const includeInactive = formData.get("includeInactive") === "on";
  const file = formData.get("file");
  if (!companyId) return { error: "Pick a company." };
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the file you exported from QuickBooks." };
  if (file.size > MAX_QB_FILE_BYTES) return { error: "That file is too big (8 MB max)." };

  const supabase = await createClient();
  try {
    const lists = await readQbFile(file, ["auto", "employees", "customers"].includes(listType) ? listType : "auto");
    if (lists.employees.length + lists.customers.length + lists.jobs.length + lists.serviceItems.length === 0) {
      return { error: "No employees, customers, jobs or service items were found in that file." };
    }
    if (mode === "preview") {
      return { preview: await previewQbLists(supabase, companyId, lists, includeInactive), fileName: file.name };
    }
    const applied = await applyQbLists(supabase, companyId, lists, includeInactive);
    refresh();
    return { applied, fileName: file.name };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: message.includes("row-level security") ? "Only office staff and admins of that company can import its lists." : message };
  }
}

export type LinkState = { error?: string; ok?: boolean } | undefined;

/** Links a QuickBooks roster name to a GradeLine person (or unlinks). */
export async function linkRoster(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const rosterId = String(formData.get("rosterId") ?? "");
  const employmentId = String(formData.get("employmentId") ?? "") || null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("link_qb_employee", { p_qb_employee_id: rosterId, p_employment_id: employmentId });
  if (error) return { error: error.message };
  refresh();
  return { ok: true };
}
