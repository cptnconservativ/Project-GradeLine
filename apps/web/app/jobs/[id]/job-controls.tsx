"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { FILE_CATEGORIES } from "@/lib/job-files";


const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Storage keys allow a limited set of characters; keep the name readable. */
function safeName(name: string) {
  return name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120);
}

/**
 * Upload plans, permits and documents to a job. Files go straight from the
 * browser to private storage (no size limit from the web server), then a
 * record is added to the job's file list. If the record can't be added, the
 * uploaded file is removed again.
 */
export function FileUploader({ companyId, jobId }: { companyId: string; jobId: string }) {
  const router = useRouter();
  const [category, setCategory] = useState("plan");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<{ text: string; error?: boolean }[]>([]);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const supabase = createBrowserSupabase();
    setBusy(true);
    const results: { text: string; error?: boolean }[] = [];

    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_BYTES) {
        results.push({ text: `${file.name}: over 100 MB, not uploaded.`, error: true });
        continue;
      }
      const path = `${companyId}/${jobId}/${crypto.randomUUID()}-${safeName(file.name)}`;
      const stored = await supabase.storage.from("job-files").upload(path, file, {
        contentType: file.type || undefined,
        upsert: false,
      });
      if (stored.error) {
        results.push({ text: `${file.name}: ${stored.error.message}`, error: true });
        continue;
      }
      const saved = await supabase.from("job_files").insert({
        company_id: companyId,
        job_id: jobId,
        category,
        file_name: file.name,
        storage_path: path,
        size_bytes: file.size,
        content_type: file.type || null,
      });
      if (saved.error) {
        await supabase.storage.from("job-files").remove([path]);
        results.push({ text: `${file.name}: ${saved.error.message}`, error: true });
        continue;
      }
      results.push({ text: `${file.name} uploaded.` });
    }

    setMessages(results);
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2 rounded-md bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Add as
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1"
          >
            {FILE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label
          className={`cursor-pointer rounded-md px-3 py-1.5 font-semibold text-white ${busy ? "bg-slate-400" : "bg-slate-900"}`}
        >
          {busy ? "Uploading…" : "Choose files…"}
          <input
            type="file"
            multiple
            disabled={busy}
            className="sr-only"
            aria-label="Upload files"
            onChange={(e) => {
              void upload(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <span className="text-xs text-slate-500">PDF plans, permits, photos… up to 100 MB each.</span>
      </div>
      {messages.map((m, i) => (
        <p key={i} className={`text-xs ${m.error ? "text-red-700" : "text-green-800"}`}>
          {m.text}
        </p>
      ))}
    </div>
  );
}
