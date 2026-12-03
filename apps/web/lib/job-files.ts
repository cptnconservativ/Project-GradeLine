/** Categories for job files (must match the job_files.category check in the database). */
export const FILE_CATEGORIES = [
  { value: "plan", label: "Plans" },
  { value: "permit", label: "Permits" },
  { value: "document", label: "Documents" },
  { value: "contract", label: "Contracts" },
  { value: "photo", label: "Photos" },
  { value: "other", label: "Other" },
] as const;

/** "12.4 MB" */
export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
