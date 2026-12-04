import "server-only";

import {
  autoMapColumns,
  findHeaderRow,
  looksLikeIif,
  normalizeName,
  QB_CUSTOMER_FIELDS,
  QB_EMPLOYEE_FIELDS,
  readQbCustomerRows,
  readQbEmployeeRows,
  readQbIif,
  type QbLists,
} from "@gradeline/core";
import { fileToRows } from "@/lib/imports";
import type { createClient } from "@/lib/supabase/server";

/**
 * QuickBooks Desktop list import: employees (roster), customers, jobs and
 * service items. Runs as the signed-in person, so row-level security limits
 * it to office staff and admins of the chosen company.
 *
 * Existing GradeLine records are never renamed or deleted. A match only
 * fills in the missing QuickBooks name; anything new is added.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const MAX_QB_FILE_BYTES = 8 * 1024 * 1024;

export async function readQbFile(file: File, listType: "auto" | "employees" | "customers"): Promise<QbLists> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".iif") || name.endsWith(".txt")) {
    const text = Buffer.from(await file.arrayBuffer()).toString("latin1");
    if (!looksLikeIif(text)) throw new Error("That doesn't look like a QuickBooks IIF file.");
    return readQbIif(text);
  }
  const rows = await fileToRows(file);
  const employeeHeader = findHeaderRow(rows, QB_EMPLOYEE_FIELDS);
  const customerHeader = findHeaderRow(rows, QB_CUSTOMER_FIELDS);
  const isEmployees =
    listType === "employees" ||
    (listType === "auto" &&
      employeeHeader >= 0 &&
      rows[employeeHeader]!.some((c) => String(c ?? "").trim().toLowerCase() === "employee"));
  const fields = isEmployees ? QB_EMPLOYEE_FIELDS : QB_CUSTOMER_FIELDS;
  let header = isEmployees ? employeeHeader : customerHeader;
  if (header < 0) header = rows.findIndex((r) => r.some((c) => String(c ?? "").trim() !== ""));
  if (header < 0) throw new Error("The file is empty.");
  const mapping = autoMapColumns(rows[header]!, fields);
  if (mapping.name === null) {
    throw new Error(
      isEmployees
        ? 'Couldn\'t find the "Employee" column. Export the Employee List from the Employee Center, or use the IIF list export.'
        : 'Couldn\'t find the "Customer" column. Export the Customer List from the Customer Center, or use the IIF list export.',
    );
  }
  const data = rows.slice(header + 1);
  return isEmployees
    ? readQbEmployeeRows(data, mapping as never, { firstRowNumber: header + 2 })
    : readQbCustomerRows(data, mapping as never, { firstRowNumber: header + 2 });
}

type Status = "new" | "matched" | "already" | "skipped";

export interface QbPreviewItem {
  name: string;
  detail: string | null;
  status: Status;
  /** What it matched in GradeLine. */
  match: string | null;
  active: boolean;
}

export interface QbPreview {
  employees: QbPreviewItem[];
  customers: QbPreviewItem[];
  jobs: QbPreviewItem[];
  serviceItems: QbPreviewItem[];
  problems: QbLists["problems"];
}

interface Existing {
  roster: { id: string; qb_name: string; employment_id: string | null }[];
  people: { id: string; name: string; qb: string | null }[];
  customers: { id: string; name: string; qb_name: string | null }[];
  jobs: { id: string; name: string; number: string | null; customer_id: string | null; qb_customer_job: string | null }[];
  items: { id: string; name: string }[];
}

async function loadExisting(supabase: Supabase, companyId: string): Promise<Existing> {
  const [roster, people, customers, jobs, items] = await Promise.all([
    supabase.from("qb_employees").select("id, qb_name, employment_id").eq("company_id", companyId),
    supabase.from("employments").select("id, qb_employee_name, profiles(full_name)").eq("company_id", companyId),
    supabase.from("customers").select("id, name, qb_name").eq("company_id", companyId),
    supabase.from("jobs").select("id, name, number, customer_id, qb_customer_job").eq("company_id", companyId),
    supabase.from("qb_service_items").select("id, name").eq("company_id", companyId),
  ]);
  return {
    roster: (roster.data ?? []) as Existing["roster"],
    people: ((people.data ?? []) as unknown as { id: string; qb_employee_name: string | null; profiles: { full_name: string } | null }[]).map((p) => ({
      id: p.id,
      name: p.profiles?.full_name ?? "",
      qb: p.qb_employee_name,
    })),
    customers: (customers.data ?? []) as Existing["customers"],
    jobs: (jobs.data ?? []) as Existing["jobs"],
    items: (items.data ?? []) as Existing["items"],
  };
}

const same = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && normalizeName(a) === normalizeName(b);
const exact = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

function findPerson(existing: Existing, qbName: string, first: string | null, last: string | null) {
  const byQb = existing.people.filter((p) => exact(p.qb, qbName));
  if (byQb.length === 1) return byQb[0]!;
  const full = first && last ? `${first} ${last}` : null;
  const byName = existing.people.filter((p) => same(p.name, qbName) || (full && same(p.name, full)));
  return byName.length === 1 ? byName[0]! : null;
}

function findCustomer(existing: Existing, qbName: string) {
  return existing.customers.find((c) => exact(c.qb_name, qbName)) ?? existing.customers.find((c) => same(c.name, qbName)) ?? null;
}

function findJob(existing: Existing, job: QbLists["jobs"][number], customerId: string | null) {
  const byQb = existing.jobs.find((j) => exact(j.qb_customer_job, job.qbCustomerJob));
  if (byQb) return byQb;
  const candidates = existing.jobs.filter((j) => !j.qb_customer_job && (customerId === null || j.customer_id === customerId) && same(j.name, job.name));
  return candidates.length === 1 ? candidates[0]! : null;
}

export async function previewQbLists(supabase: Supabase, companyId: string, lists: QbLists, includeInactive: boolean): Promise<QbPreview> {
  const existing = await loadExisting(supabase, companyId);
  const skip = (active: boolean) => !active && !includeInactive;

  return {
    employees: lists.employees.map((e) => {
      const inRoster = existing.roster.find((r) => exact(r.qb_name, e.qbName));
      const person = findPerson(existing, e.qbName, e.firstName, e.lastName);
      return {
        name: e.qbName,
        detail: [e.email, e.phone].filter(Boolean).join(" · ") || null,
        status: inRoster ? "already" : skip(e.active) ? "skipped" : person ? "matched" : "new",
        match: person ? person.name : null,
        active: e.active,
      };
    }),
    customers: lists.customers.map((c) => {
      const found = findCustomer(existing, c.qbName);
      return {
        name: c.qbName,
        detail: c.phone,
        status: found ? (found.qb_name ? "already" : "matched") : skip(c.active) ? "skipped" : "new",
        match: found?.name ?? null,
        active: c.active,
      };
    }),
    jobs: lists.jobs.map((j) => {
      const found = findJob(existing, j, findCustomer(existing, j.customer)?.id ?? null);
      return {
        name: j.qbCustomerJob,
        detail: [j.status, j.address].filter(Boolean).join(" · "),
        status: found ? (found.qb_customer_job ? "already" : "matched") : skip(j.active) ? "skipped" : "new",
        match: found ? `${found.number ?? ""} ${found.name}`.trim() : null,
        active: j.active,
      };
    }),
    serviceItems: lists.serviceItems.map((s) => ({
      name: s.name,
      detail: null,
      status: existing.items.some((i) => exact(i.name, s.name)) ? "already" : skip(s.active) ? "skipped" : "new",
      match: null,
      active: s.active,
    })),
    problems: lists.problems,
  };
}

export interface QbApplyResult {
  rosterAdded: number;
  rosterUpdated: number;
  peopleLinked: number;
  customersAdded: number;
  customersMatched: number;
  jobsAdded: number;
  jobsMatched: number;
  serviceItems: number;
}

export async function applyQbLists(supabase: Supabase, companyId: string, lists: QbLists, includeInactive: boolean): Promise<QbApplyResult> {
  const existing = await loadExisting(supabase, companyId);
  const keep = (active: boolean) => active || includeInactive;
  const result: QbApplyResult = { rosterAdded: 0, rosterUpdated: 0, peopleLinked: 0, customersAdded: 0, customersMatched: 0, jobsAdded: 0, jobsMatched: 0, serviceItems: 0 };
  const fail = (what: string, error: { message: string } | null) => {
    if (error) throw new Error(`${what}: ${error.message}`);
  };

  // Employees → roster (existing roster rows keep their link; details refresh).
  const rosterRows = lists.employees
    .filter((e) => keep(e.active) || existing.roster.some((r) => exact(r.qb_name, e.qbName)))
    .map((e) => ({
      company_id: companyId,
      qb_name: e.qbName,
      first_name: e.firstName,
      last_name: e.lastName,
      email: e.email,
      phone: e.phone,
      active: e.active,
    }));
  if (rosterRows.length) {
    const { data, error } = await supabase.from("qb_employees").upsert(rosterRows, { onConflict: "company_id,qb_name" }).select("id, qb_name, employment_id");
    fail("Saving employees", error);
    for (const row of data ?? []) {
      const wasThere = existing.roster.some((r) => exact(r.qb_name, row.qb_name as string));
      if (wasThere) result.rosterUpdated++;
      else result.rosterAdded++;
      if (row.employment_id) continue;
      const e = lists.employees.find((x) => x.qbName === row.qb_name)!;
      const person = findPerson(existing, e.qbName, e.firstName, e.lastName);
      if (person && !existing.roster.some((r) => r.employment_id === person.id)) {
        const { error: linkError } = await supabase.rpc("link_qb_employee", { p_qb_employee_id: row.id, p_employment_id: person.id });
        fail(`Linking ${e.qbName}`, linkError);
        existing.roster.push({ id: row.id as string, qb_name: row.qb_name as string, employment_id: person.id });
        result.peopleLinked++;
      }
    }
  }

  // Customers.
  const customerIds = new Map<string, string>();
  for (const c of lists.customers) {
    const found = findCustomer(existing, c.qbName);
    if (found) {
      customerIds.set(c.qbName.toLowerCase(), found.id);
      if (!found.qb_name) {
        const { error } = await supabase.from("customers").update({ qb_name: c.qbName }).eq("id", found.id);
        fail(`Updating ${c.qbName}`, error);
        found.qb_name = c.qbName;
        result.customersMatched++;
      }
      continue;
    }
    const needed = keep(c.active) || lists.jobs.some((j) => keep(j.active) && exact(j.customer, c.qbName));
    if (!needed) continue;
    const { data, error } = await supabase
      .from("customers")
      .insert({ company_id: companyId, name: c.qbName, qb_name: c.qbName, email: c.email, phone: c.phone, active: c.active })
      .select("id")
      .single();
    fail(`Adding ${c.qbName}`, error);
    customerIds.set(c.qbName.toLowerCase(), data!.id as string);
    existing.customers.push({ id: data!.id as string, name: c.qbName, qb_name: c.qbName });
    result.customersAdded++;
  }

  // Jobs.
  for (const j of lists.jobs) {
    const customerId = customerIds.get(j.customer.toLowerCase()) ?? findCustomer(existing, j.customer)?.id ?? null;
    const found = findJob(existing, j, customerId);
    if (found) {
      if (!found.qb_customer_job) {
        const { error } = await supabase.from("jobs").update({ qb_customer_job: j.qbCustomerJob }).eq("id", found.id);
        fail(`Updating ${j.qbCustomerJob}`, error);
        found.qb_customer_job = j.qbCustomerJob;
        result.jobsMatched++;
      }
      continue;
    }
    if (!keep(j.active)) continue;
    const { data, error } = await supabase
      .from("jobs")
      .insert({ company_id: companyId, customer_id: customerId, name: j.name, status: j.status, address: j.address, qb_customer_job: j.qbCustomerJob })
      .select("id")
      .single();
    fail(`Adding ${j.qbCustomerJob}`, error);
    existing.jobs.push({ id: data!.id as string, name: j.name, number: null, customer_id: customerId, qb_customer_job: j.qbCustomerJob });
    result.jobsAdded++;
  }

  // Service items.
  const items = lists.serviceItems.filter((s) => keep(s.active)).map((s) => ({ company_id: companyId, name: s.name, active: s.active }));
  if (items.length) {
    const { error } = await supabase.from("qb_service_items").upsert(items, { onConflict: "company_id,name" });
    fail("Saving service items", error);
    result.serviceItems = items.length;
  }

  return result;
}
