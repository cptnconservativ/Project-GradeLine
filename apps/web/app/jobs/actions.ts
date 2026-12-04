"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Job page changes. The database decides who may do each one. */


export async function deleteJobFile(formData: FormData) {
  const fileId = String(formData.get("fileId") ?? "");
  const supabase = await createClient();
  const { data: file } = await supabase.from("job_files").select("storage_path").eq("id", fileId).maybeSingle();
  if (!file) return;
  // Remove the record first: if that's refused (not office staff), the file stays.
  const { error } = await supabase.from("job_files").delete().eq("id", fileId);
  if (error) throw new Error(error.message);
  await supabase.storage.from("job-files").remove([file.storage_path]);
  refresh();
}
