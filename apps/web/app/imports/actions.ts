"use server";

import { normalizeName } from "@gradeline/core";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  fileToRows,
  IMPORT_KINDS,
  MAX_IMPORT_BYTES,
  planColumns,
  saveImport,
  type ImportKind,
} from "@/lib/imports";
import { createClient } from "@/lib/supabase/server";

/**
 * Upload a Buildertrend export, match names, undo an import.
 * Row-level security limits all of this to office staff and admins.
 */

export interface ColumnChoice {
  headers: string[];
  fields: { key: string; label: string; required: boolean; column: number | null }[];
}

export type UploadState =
  | { error?: string; columns?: ColumnChoice; columnsReason?: string }
  | undefined;

export async function uploadImport(_prev: UploadState, formData: FormData): Promise<UploadState> {
  const companyId = String(formData.get("companyId") ?? "");
  const kind = String(formData.get("kind") ?? "") as ImportKind;
  const file = formData.get("file");
  const chooseColumns = formData.get("chooseColumns") === "on";
  const columnsSubmitted = formData.get("columnsSubmitted") === "1";

  if (!(kind in IMPORT_KINDS)) return { error: "Pick what kind of export this is." };
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the exported file." };
  if (file.size > MAX_IMPORT_BYTES) return { error: "That file is over 8 MB. Export a shorter date range." };

  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("id, time_zone").eq("id", companyId).maybeSingle();
  if (!company) return { error: "Pick a company." };

  let rows;
  try {
    rows = await fileToRows(file);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The file couldn't be read." };
  }

  // The person's own column choices, if they made any ("" = not in this file).
  const overrides: Record<string, number | null> = {};
  if (columnsSubmitted) {
    for (const field of IMPORT_KINDS[kind].fields) {
      const value = String(formData.get(`col_${field.key}`) ?? "");
      overrides[field.key] = value === "" ? null : Number(value);
    }
  }

  const plan = planColumns(rows, kind, columnsSubmitted ? overrides : undefined);
  if (!plan) return { error: "This file is empty." };

  if (plan.missing.length > 0 || (chooseColumns && !columnsSubmitted)) {
    return {
      columnsReason:
        plan.missing.length > 0
          ? `Pick the column for: ${plan.missing.map((f) => f.label).join(", ")}. (Is this a ${IMPORT_KINDS[kind].label} export?)`
          : "Check which column feeds each field, then import.",
      columns: {
        headers: plan.headers,
        fields: IMPORT_KINDS[kind].fields.map((f) => ({
          key: f.key,
          label: f.label,
          required: Boolean(f.required),
          column: plan.mapping[f.key] ?? null,
        })),
      },
    };
  }

  let batchId: string;
  try {
    const outcome = await saveImport(supabase, {
      companyId,
      timeZone: company.time_zone,
      kind,
      fileName: file.name,
      rows,
      plan,
    });
    batchId = outcome.batchId;
    if (outcome.imported === 0 && outcome.duplicates > 0) {
      await supabase.from("import_batches").delete().eq("id", batchId);
      return { error: `Every row in this file (${outcome.duplicates}) was already imported. Nothing new to add.` };
    }
  } catch (error) {
    return { error: `Import failed: ${error instanceof Error ? error.message : String(error)}` };
  }

  redirect(`/imports/${batchId}`);
}

export type MatchState = { error?: string; ok?: boolean } | undefined;

const MATCH_TARGETS = {
  employee: { table: "imported_time_entries", nameColumn: "employee_name", idColumn: "employment_id" },
  job: { table: "imported_time_entries", nameColumn: "job_name", idColumn: "job_id" },
  cost_code: { table: "imported_time_entries", nameColumn: "cost_code_name", idColumn: "cost_code_id" },
} as const;

/**
 * "This Buildertrend name is that GradeLine record." Saved for future imports
 * and applied to every unmatched row with the same name.
 */
export async function saveMatch(_prev: MatchState, formData: FormData): Promise<MatchState> {
  const companyId = String(formData.get("companyId") ?? "");
  const kind = String(formData.get("kind") ?? "") as keyof typeof MATCH_TARGETS;
  const sourceName = String(formData.get("sourceName") ?? "");
  const targetId = String(formData.get("targetId") ?? "");
  if (!(kind in MATCH_TARGETS)) return { error: "Unknown match type." };
  if (!targetId) return { error: "Pick who or what this is first." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("name_mappings")
    .upsert(
      { company_id: companyId, kind, source_key: normalizeName(sourceName), target_id: targetId },
      { onConflict: "company_id,kind,source_key" },
    );
  if (error) return { error: error.message };

  const target = MATCH_TARGETS[kind];
  const update = await supabase
    .from(target.table)
    .update({ [target.idColumn]: targetId })
    .eq("company_id", companyId)
    .eq(target.nameColumn, sourceName)
    .is(target.idColumn, null);
  if (update.error) return { error: update.error.message };

  if (kind === "job") {
    const schedule = await supabase
      .from("schedule_items")
      .update({ job_id: targetId })
      .eq("company_id", companyId)
      .eq("job_name", sourceName)
      .is("job_id", null);
    if (schedule.error) return { error: schedule.error.message };
  }

  refresh();
  return { ok: true };
}

/** Undo: removes the import and everything it brought in. */
export async function deleteImport(formData: FormData) {
  const batchId = String(formData.get("batchId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.from("import_batches").delete().eq("id", batchId);
  if (error) throw new Error(error.message);
  redirect("/imports");
}
