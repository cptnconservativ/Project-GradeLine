import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Downloads a saved payroll export: /payroll/exports/<id>/iif or /csv.
 * Row-level security means only that company's office staff get a file.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/payroll/exports/[id]/[format]">) {
  const { id, format } = await ctx.params;
  if (format !== "iif" && format !== "csv") return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data } = await supabase
    .from("payroll_exports")
    .select("file_iif, file_csv, week_start, companies(short_name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return new Response("Not found, or you can't see it.", { status: 404 });

  const company = (data.companies as unknown as { short_name: string } | null)?.short_name ?? "company";
  const filename = `${company}-payroll-week-of-${data.week_start}.${format}`.replace(/[^A-Za-z0-9._-]/g, "_");
  return new Response(format === "iif" ? data.file_iif : data.file_csv, {
    headers: {
      "Content-Type": format === "iif" ? "text/plain; charset=utf-8" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
