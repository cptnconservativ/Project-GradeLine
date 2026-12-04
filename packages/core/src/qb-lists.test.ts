import { describe, expect, it } from "vitest";
import {
  looksLikeIif,
  parseIif,
  qbJobStatus,
  QB_CUSTOMER_FIELDS,
  QB_EMPLOYEE_FIELDS,
  readQbCustomerRows,
  readQbEmployeeRows,
  readQbIif,
  splitCustomerJob,
} from "./qb-lists";
import { autoMapColumns, findHeaderRow } from "./spreadsheet";

// A small fictional IIF list export, shaped like QuickBooks Desktop's.
const IIF = [
  "!HDR\tPROD\tVER\tREL\tIIFVER\tDATE\tTIME\tACCNTNT\tACCNTNTSPLITTIME",
  "HDR\tQuickBooks Pro\tVersion 33.0D\tRelease R5P\t1\t2026-12-04\t1733300000\tN\t0",
  "!EMP\tNAME\tINIT\tADDR1\tSSNO\tPHONE1\tEMAIL\tHIDDEN\tFIRSTNAME\tLASTNAME\tRELEASED",
  "EMP\tSam Operator\t\t123 Fake St\t000-00-0000\t605-555-0104\tsam@example.com\tN\tSam\tOperator\t",
  'EMP\t"Old Hand"\t\t\t\t\t\tN\tOld\tHand\t06/30/2025',
  "EMP\tHidden Person\t\t\t\t\t\tY\tHidden\tPerson\t",
  "!CUST\tNAME\tBADDR1\tSADDR1\tSADDR2\tPHONE1\tEMAIL\tHIDDEN\tJOBSTATUS",
  "CUST\tSmith Homes\t\t\t\t605-555-0200\toffice@example.com\tN\t0",
  "CUST\tSmith Homes:Lot 14 Prairie View\t\t8514 S Bluestem Ave\tSioux Falls, SD\t\t\tN\t3",
  "CUST\tSmith Homes:Lot 15\t\t\t\t\t\tN\t1",
  "CUST\tJones, Alex and Morgan:Jones Residence:Garage\t\t\t\t\t\tY\t4",
  "!INVITEM\tNAME\tINVITEMTYPE\tDESC\tHIDDEN",
  "INVITEM\tExcavation\tSERV\tDigging\tN",
  "INVITEM\tSite Prep:Topsoil\tSERV\t\tN",
  "INVITEM\tRock\tINVENTORY\t\tN",
  "!ENDGRP",
].join("\r\n");

describe("parseIif", () => {
  it("uses each !TYPE header for the column names and strips quotes", () => {
    const records = parseIif(IIF);
    const emp = records.filter((r) => r.type === "EMP");
    expect(emp).toHaveLength(3);
    expect(emp[1]!.fields.NAME).toBe("Old Hand");
    expect(emp[0]!.line).toBe(4);
    expect(looksLikeIif(IIF)).toBe(true);
    expect(looksLikeIif("Name,Phone\nA,B")).toBe(false);
  });
});

describe("readQbIif", () => {
  const lists = readQbIif(IIF);

  it("reads employees (active, released or hidden) and never the SSN or address", () => {
    expect(lists.employees.map((e) => [e.qbName, e.active])).toEqual([
      ["Sam Operator", true],
      ["Old Hand", false],
      ["Hidden Person", false],
    ]);
    expect(lists.employees[0]).toEqual({
      qbName: "Sam Operator",
      firstName: "Sam",
      lastName: "Operator",
      email: "sam@example.com",
      phone: "605-555-0104",
      active: true,
    });
    expect(JSON.stringify(lists)).not.toContain("000-00-0000");
    expect(JSON.stringify(lists)).not.toContain("123 Fake St");
  });

  it("splits Customer:Job names and maps job status", () => {
    expect(lists.jobs).toEqual([
      { qbCustomerJob: "Smith Homes:Lot 14 Prairie View", customer: "Smith Homes", name: "Lot 14 Prairie View", status: "active", address: "8514 S Bluestem Ave, Sioux Falls, SD", active: true },
      { qbCustomerJob: "Smith Homes:Lot 15", customer: "Smith Homes", name: "Lot 15", status: "bidding", address: null, active: true },
      {
        qbCustomerJob: "Jones, Alex and Morgan:Jones Residence:Garage",
        customer: "Jones, Alex and Morgan",
        name: "Jones Residence:Garage",
        status: "closed",
        address: null,
        active: false,
      },
    ]);
  });

  it("adds customers that only appear as a job's parent", () => {
    expect(lists.customers.map((c) => c.qbName)).toEqual(["Smith Homes", "Jones, Alex and Morgan"]);
    expect(lists.customers[0]).toMatchObject({ phone: "605-555-0200", email: "office@example.com" });
  });

  it("keeps only service items", () => {
    expect(lists.serviceItems).toEqual([
      { name: "Excavation", active: true },
      { name: "Site Prep:Topsoil", active: true },
    ]);
  });
});

describe("QuickBooks Excel lists", () => {
  it("reads an employee list export", () => {
    const rows = [
      ["Employee Contact List"],
      ["", "Active Status", "Employee", "First Name", "Last Name", "Main Phone", "Main Email"],
      ["", "Active", "Sam Operator", "Sam", "Operator", "605-555-0104", "sam@example.com"],
      ["", "Inactive", "Old Hand", "Old", "Hand", "", ""],
      [],
    ];
    const header = findHeaderRow(rows, QB_EMPLOYEE_FIELDS);
    expect(header).toBe(1);
    const mapping = autoMapColumns(rows[header]!, QB_EMPLOYEE_FIELDS);
    const lists = readQbEmployeeRows(rows.slice(header + 1), mapping, { firstRowNumber: header + 2 });
    expect(lists.employees.map((e) => [e.qbName, e.active, e.email])).toEqual([
      ["Sam Operator", true, "sam@example.com"],
      ["Old Hand", false, null],
    ]);
  });

  it("reads a customer:job list export", () => {
    const rows = [
      ["Customer", "Job Status", "Ship To Address 1", "Main Phone", "Active Status"],
      ["Smith Homes", "", "", "605-555-0200", "Active"],
      ["Smith Homes:Lot 14 Prairie View", "In progress", "8514 S Bluestem Ave", "", "Active"],
      ["Prairie View Development LLC:Ph 3", "Awarded", "", "", "Active"],
      ["", "", "", "", ""],
      ["TOTAL", "", "", "", ""],
    ];
    const mapping = autoMapColumns(rows[0]!, QB_CUSTOMER_FIELDS);
    const lists = readQbCustomerRows(rows.slice(1), mapping, { firstRowNumber: 2 });
    expect(lists.customers.map((c) => c.qbName)).toEqual(["Smith Homes", "Prairie View Development LLC"]);
    expect(lists.jobs.map((j) => [j.qbCustomerJob, j.status, j.address])).toEqual([
      ["Smith Homes:Lot 14 Prairie View", "active", "8514 S Bluestem Ave"],
      ["Prairie View Development LLC:Ph 3", "scheduled", null],
    ]);
  });
});

describe("helpers", () => {
  it("splitCustomerJob", () => {
    expect(splitCustomerJob("Smith Homes")).toBeNull();
    expect(splitCustomerJob("A:B:C")).toEqual({ customer: "A", job: "B:C" });
  });
  it("qbJobStatus", () => {
    expect(qbJobStatus("5", true)).toBe("closed");
    expect(qbJobStatus("", false)).toBe("closed");
    expect(qbJobStatus(null, true)).toBe("active");
  });
});
