import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Opens a job file. Checks the person can see it (row-level security), then
 * sends them to a private link that works for 2 minutes. Links in the page
 * point here, so they never go stale.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/jobs/[id]/files/[fileId]">) {
  const { fileId } = await ctx.params;
  const download = request.nextUrl.searchParams.get("download") === "1";
  const supabase = await createClient();

  const { data: file } = await supabase
    .from("job_files")
    .select("storage_path, file_name")
    .eq("id", fileId)
    .maybeSingle();
  if (!file) return new Response("File not found, or you don't have access to it.", { status: 404 });

  const { data, error } = await supabase.storage
    .from("job-files")
    .createSignedUrl(file.storage_path, 120, download ? { download: file.file_name } : undefined);
  if (error || !data) return new Response("Could not open the file. Try again.", { status: 502 });

  redirect(data.signedUrl);
}
