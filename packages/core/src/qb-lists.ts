/**
 * Reads QuickBooks Desktop lists: employees, customers, jobs and service
 * items. Two kinds of file work:
 *
 *  1. IIF list export (recommended): in QuickBooks, File → Utilities →
 *     Export → Lists to IIF Files, tick Customer List, Employee List and Item
 *     List. One file has everything, with exact QuickBooks names.
 *  2. Excel / CSV of the Employee or Customer list (Employee Center or
 *     Customer Center → Excel → Export … List). Column headings are a best
 *     guess until checked against a real export; the person can pick columns.
 *
 * Only names, contact details, active/inactive and job status are read.
 * Never Social Security numbers, pay rates or addresses of employees: they are
 * skipped even when the file has them.
 */

import { cellText, type Cell, type ColumnMapping, type FieldSpec, type RowProblem } from "./spreadsheet";
import type { JobStatus } from "./types";

export interface QbEmployee {
  /** Exact QuickBooks name, used on payroll exports. */
  qbName: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  active: boolean;
}

export interface QbCustomer {
  qbName: string;
  email: string | null;
  phone: string | null;
  active: boolean;
}

export interface QbJob {
  /** Full "Customer:Job" name, exactly as QuickBooks has it. */
  qbCustomerJob: string;
  /** Top-level customer name. */
  customer: string;
  /** Job part of the name ("Job" or "Job:Sub-job"). */
  name: string;
  status: JobStatus;
  address: string | null;
  active: boolean;
}

export interface QbLists {
  employees: QbEmployee[];
  customers: QbCustomer[];
  jobs: QbJob[];
  serviceItems: { name: string; active: boolean }[];
  problems: RowProblem[];
}

const emptyLists = (): QbLists => ({ employees: [], customers: [], jobs: [], serviceItems: [], problems: [] });

// ---------------------------------------------------------------------------
// IIF
// ---------------------------------------------------------------------------

export interface IifRecord {
  /** 1-based line number in the file. */
  line: number;
  type: string;
  fields: Record<string, string>;
}

function iifValue(raw: string): string {
  const v = raw.trim();
  return v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1).replace(/""/g, '"') : v;
}

/** Splits an IIF file into records, using each "!TYPE" header line for the column names. */
export function parseIif(text: string): IifRecord[] {
  const headers = new Map<string, string[]>();
  const records: IifRecord[] = [];
  text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .forEach((rawLine, index) => {
      if (!rawLine.trim()) return;
      const cells = rawLine.split("\t").map(iifValue);
      const first = cells[0] ?? "";
      if (first.startsWith("!")) {
        headers.set(first.slice(1).toUpperCase(), cells.slice(1).map((c) => c.toUpperCase()));
        return;
      }
      const type = first.toUpperCase();
      const columns = headers.get(type);
      if (!columns) return;
      const fields: Record<string, string> = {};
      columns.forEach((col, i) => {
        fields[col] = cells[i + 1] ?? "";
      });
      records.push({ line: index + 1, type, fields });
    });
  return records;
}

export function looksLikeIif(text: string): boolean {
  return /^﻿?!\w+\t/m.test(text.slice(0, 5000));
}

const yes = (v: string | undefined) => /^(y|yes|true|1)$/i.test((v ?? "").trim());
const orNull = (v: string | undefined) => (v ?? "").trim() || null;

/** QuickBooks job status (IIF number or text) → GradeLine job status. */
export function qbJobStatus(value: string | null | undefined, active: boolean): JobStatus {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "1" || v === "pending") return "bidding";
  if (v === "2" || v === "awarded") return "scheduled";
  if (v === "3" || v === "in progress") return "active";
  if (v === "4" || v === "closed" || v === "5" || v === "not awarded") return "closed";
  return active ? "active" : "closed";
}

/** "Smith Homes:Lot 14" → customer "Smith Homes", job "Lot 14". null for a plain customer. */
export function splitCustomerJob(fullName: string): { customer: string; job: string } | null {
  const i = fullName.indexOf(":");
  if (i < 0) return null;
  const customer = fullName.slice(0, i).trim();
  const job = fullName.slice(i + 1).trim();
  return customer && job ? { customer, job } : null;
}

function joinAddress(parts: (string | undefined)[]): string | null {
  const text = parts.map((p) => (p ?? "").trim()).filter(Boolean).join(", ");
  return text || null;
}

/** Reads employees, customers, jobs and service items from an IIF list export. */
export function readQbIif(text: string): QbLists {
  const lists = emptyLists();
  for (const r of parseIif(text)) {
    const f = r.fields;
    const name = (f.NAME ?? "").trim();
    if (r.type === "EMP") {
      if (!name) {
        lists.problems.push({ row: r.line, message: "Employee with no name" });
        continue;
      }
      lists.employees.push({
        qbName: name,
        firstName: orNull(f.FIRSTNAME),
        lastName: orNull(f.LASTNAME),
        email: orNull(f.EMAIL),
        phone: orNull(f.PHONE1 ?? f.PHONE),
        active: !yes(f.HIDDEN) && !(f.RELEASED ?? "").trim(),
      });
    } else if (r.type === "CUST") {
      if (!name) {
        lists.problems.push({ row: r.line, message: "Customer with no name" });
        continue;
      }
      const active = !yes(f.HIDDEN);
      const split = splitCustomerJob(name);
      if (split) {
        lists.jobs.push({
          qbCustomerJob: name,
          customer: split.customer,
          name: split.job,
          status: qbJobStatus(f.JOBSTATUS, active),
          address: joinAddress([f.SADDR1, f.SADDR2, f.SADDR3, f.SADDR4]) ?? null,
          active,
        });
      } else {
        lists.customers.push({ qbName: name, email: orNull(f.EMAIL), phone: orNull(f.PHONE1 ?? f.PHONE), active });
      }
    } else if (r.type === "INVITEM") {
      if (name && (f.INVITEMTYPE ?? "").toUpperCase() === "SERV") {
        lists.serviceItems.push({ name, active: !yes(f.HIDDEN) });
      }
    }
  }
  addMissingCustomers(lists);
  return lists;
}

/** A job's customer might not be its own row (e.g. an Excel export of jobs only). */
function addMissingCustomers(lists: QbLists) {
  const known = new Set(lists.customers.map((c) => c.qbName.toLowerCase()));
  for (const j of lists.jobs) {
    if (!known.has(j.customer.toLowerCase())) {
      known.add(j.customer.toLowerCase());
      lists.customers.push({ qbName: j.customer, email: null, phone: null, active: true });
    }
  }
}

// ---------------------------------------------------------------------------
// Excel / CSV lists
// ---------------------------------------------------------------------------

export type QbEmployeeField = "name" | "firstName" | "lastName" | "email" | "phone" | "active";
export type QbCustomerField = "name" | "jobStatus" | "address" | "email" | "phone" | "active";

export const QB_EMPLOYEE_FIELDS: FieldSpec<QbEmployeeField>[] = [
  { key: "name", label: "Employee (QuickBooks name)", required: true, synonyms: ["employee", "name", "full name", "employee name"] },
  { key: "firstName", label: "First name", synonyms: ["first name", "first"] },
  { key: "lastName", label: "Last name", synonyms: ["last name", "last"] },
  { key: "email", label: "Email", synonyms: ["main email", "email", "e mail"] },
  { key: "phone", label: "Phone", synonyms: ["main phone", "phone", "mobile", "cell"] },
  { key: "active", label: "Active status", synonyms: ["active status", "status", "active"] },
];

export const QB_CUSTOMER_FIELDS: FieldSpec<QbCustomerField>[] = [
  {
    key: "name",
    label: "Customer:Job (QuickBooks name)",
    required: true,
    synonyms: ["customer job", "customer", "name", "full name", "customer full name"],
  },
  { key: "jobStatus", label: "Job status", synonyms: ["job status"] },
  { key: "address", label: "Job / ship-to address", synonyms: ["ship to address 1", "ship to", "ship to 1", "job site", "address", "bill to"] },
  { key: "email", label: "Email", synonyms: ["main email", "email", "e mail"] },
  { key: "phone", label: "Phone", synonyms: ["main phone", "phone"] },
  { key: "active", label: "Active status", synonyms: ["active status", "status", "active"] },
];

function activeCell(value: Cell): boolean {
  const v = cellText(value).toLowerCase();
  if (!v) return true;
  return !/^(inactive|no|n|false|0|hidden)$/.test(v);
}

function pick<K extends string>(cells: Cell[], mapping: ColumnMapping<K>, key: K): Cell {
  const i = mapping[key];
  return i === null || i === undefined ? null : cells[i];
}

export function readQbEmployeeRows(
  dataRows: Cell[][],
  mapping: ColumnMapping<QbEmployeeField>,
  options: { firstRowNumber: number },
): QbLists {
  const lists = emptyLists();
  dataRows.forEach((cells, index) => {
    if (cells.every((c) => cellText(c) === "")) return;
    const name = cellText(pick(cells, mapping, "name"));
    if (!name) {
      lists.problems.push({ row: options.firstRowNumber + index, message: "No employee name" });
      return;
    }
    if (/^total\b/i.test(name)) return;
    lists.employees.push({
      qbName: name,
      firstName: cellText(pick(cells, mapping, "firstName")) || null,
      lastName: cellText(pick(cells, mapping, "lastName")) || null,
      email: cellText(pick(cells, mapping, "email")) || null,
      phone: cellText(pick(cells, mapping, "phone")) || null,
      active: activeCell(pick(cells, mapping, "active")),
    });
  });
  return lists;
}

export function readQbCustomerRows(
  dataRows: Cell[][],
  mapping: ColumnMapping<QbCustomerField>,
  options: { firstRowNumber: number },
): QbLists {
  const lists = emptyLists();
  dataRows.forEach((cells, index) => {
    if (cells.every((c) => cellText(c) === "")) return;
    const name = cellText(pick(cells, mapping, "name"));
    if (!name) {
      lists.problems.push({ row: options.firstRowNumber + index, message: "No customer name" });
      return;
    }
    if (/^total\b/i.test(name)) return;
    const active = activeCell(pick(cells, mapping, "active"));
    const split = splitCustomerJob(name);
    if (split) {
      lists.jobs.push({
        qbCustomerJob: name,
        customer: split.customer,
        name: split.job,
        status: qbJobStatus(cellText(pick(cells, mapping, "jobStatus")), active),
        address: cellText(pick(cells, mapping, "address")) || null,
        active,
      });
    } else {
      lists.customers.push({
        qbName: name,
        email: cellText(pick(cells, mapping, "email")) || null,
        phone: cellText(pick(cells, mapping, "phone")) || null,
        active,
      });
    }
  });
  addMissingCustomers(lists);
  return lists;
}
