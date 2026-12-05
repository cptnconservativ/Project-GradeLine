/** Job choices shared by the job pages and the job form. */

export const JOB_STATUSES = [
  { value: "bidding", label: "Bidding" },
  { value: "scheduled", label: "Scheduled" },
  { value: "active", label: "Active" },
  { value: "on_hold", label: "On hold" },
  { value: "complete", label: "Complete" },
  { value: "closed", label: "Closed" },
] as const;

/**
 * Job types. "overhead" (shop, yard, office) has no job site, so clock-ins
 * there are never checked against a location.
 */
export const JOB_TYPES = [
  { value: "utility_install", label: "Utilities (sewer, water, storm)" },
  { value: "commercial_site", label: "Commercial site work" },
  { value: "house_dig", label: "House dig (residential)" },
  { value: "sf_home", label: "Single-family home" },
  { value: "commercial_building", label: "Commercial building" },
  { value: "overhead", label: "Shop / yard / overhead (no job site)" },
] as const;

export function jobTypeLabel(value: string | null): string | null {
  return JOB_TYPES.find((t) => t.value === value)?.label ?? value;
}

export interface JobFormValues {
  id?: string;
  companyId: string;
  number: string;
  name: string;
  customerName: string;
  status: string;
  jobType: string;
  address: string;
  location: string;
  radiusFeet: number;
  qbCustomerJob: string;
  notes: string;
}
