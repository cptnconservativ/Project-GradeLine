import { describe, expect, it } from "vitest";
import {
  BT_SCHEDULE_FIELDS,
  BT_TIME_FIELDS,
  readBuildertrendSchedule,
  readBuildertrendTime,
} from "./buildertrend";
import { autoMapColumns, findHeaderRow, parseCsv } from "./spreadsheet";

// A made-up export in the shape we expect from Buildertrend's Time Clock.
const TIME_CSV = `Time Clock Report,,,,,,,
"Nov 29, 2026 - Dec 5, 2026",,,,,,,
User,Job,Date,Clock In,Clock Out,Break,Total Hours,Cost Code,Notes,Approved
"Operator, Sam",P-2601 Prairie View Subdivision Phase 2,11/30/2026,7:00 AM,5:30 PM,30,10.00,04-100 Sanitary sewer main,MH 4 to MH 5,Yes
Sam Operator,P-2603 Warehouse 3 site work,12/1/2026,7:00 AM,4:00 PM,0:30,8:30,03-100 Mass excavation,,No
Night Crew,P-2601,12/2/2026,10:00 PM,6:00 AM,0,,,overnight,
No Hours,P-2601,12/2/2026,,,,,,,
,,,,,,,,,
Totals,,,,,,18:30,,,
,P-2601,12/2/2026,7:00 AM,3:00 PM,,,,,
`;

function readTime(csv: string) {
  const rows = parseCsv(csv);
  const headerIndex = findHeaderRow(rows, BT_TIME_FIELDS);
  const mapping = autoMapColumns(rows[headerIndex]!, BT_TIME_FIELDS);
  return readBuildertrendTime(rows.slice(headerIndex + 1), mapping, {
    timeZone: "America/Chicago",
    firstRowNumber: headerIndex + 2,
  });
}

describe("readBuildertrendTime", () => {
  const result = readTime(TIME_CSV);

  it("finds the header row under the title lines and maps every column", () => {
    const rows = parseCsv(TIME_CSV);
    const headerIndex = findHeaderRow(rows, BT_TIME_FIELDS);
    expect(headerIndex).toBe(2);
    const mapping = autoMapColumns(rows[headerIndex]!, BT_TIME_FIELDS);
    expect(mapping).toMatchObject({ employee: 0, job: 1, date: 2, clockIn: 3, clockOut: 4, breakMinutes: 5, totalHours: 6, costCode: 7, notes: 8, approval: 9 });
  });

  it("reads a normal shift in the company's time zone", () => {
    const first = result.rows[0]!;
    expect(first).toMatchObject({
      employee: "Operator, Sam",
      job: "P-2601 Prairie View Subdivision Phase 2",
      workDate: "2026-11-30",
      clockIn: "2026-11-30T13:00:00.000Z",
      clockOut: "2026-11-30T23:30:00.000Z",
      breakMinutes: 30,
      totalMinutes: 600,
      costCode: "04-100 Sanitary sewer main",
      approved: true,
    });
  });

  it("accepts h:mm breaks and totals", () => {
    expect(result.rows[1]).toMatchObject({ breakMinutes: 30, totalMinutes: 510, approved: false, notes: null });
  });

  it("handles a shift past midnight and computes hours when there's no total", () => {
    expect(result.rows[2]).toMatchObject({
      employee: "Night Crew",
      clockIn: "2026-12-03T04:00:00.000Z",
      clockOut: "2026-12-03T12:00:00.000Z",
      totalMinutes: 480,
    });
  });

  it("reports bad rows by spreadsheet row number and skips blanks and totals", () => {
    expect(result.rows).toHaveLength(3);
    expect(result.problems).toEqual([
      { row: 7, message: "No hours: needs clock in and out, or a total" },
      { row: 10, message: "No employee name" },
    ]);
    expect(result.skipped).toBe(2);
  });

  it("flags an impossible shift", () => {
    const bad = readTime("User,Job,Date,Clock In,Clock Out,Break\nSam,P-1,12/1/2026,7:00,8:00,90\n");
    expect(bad.problems).toEqual([{ row: 2, message: "Break is longer than the shift" }]);
  });
});

const SCHEDULE_CSV = `Title,Job,Start Date,End Date,Duration,Assigned To,Status,Phase
Footings,B-2601 Warehouse 3,12/7/2026,12/9/2026,3,Framing Crew,Not Started,Foundation
Pour slab,B-2601 Warehouse 3,12/14/2026,,2,,50%,Foundation
Walk-through,B-2601 Warehouse 3,12/20/2026,,,Owner,Complete,
No date,B-2601,,,,,,
`;

describe("readBuildertrendSchedule", () => {
  const rows = parseCsv(SCHEDULE_CSV);
  const headerIndex = findHeaderRow(rows, BT_SCHEDULE_FIELDS);
  const mapping = autoMapColumns(rows[headerIndex]!, BT_SCHEDULE_FIELDS);
  const result = readBuildertrendSchedule(rows.slice(headerIndex + 1), mapping, { firstRowNumber: headerIndex + 2 });

  it("reads dates, assignees, progress and phase", () => {
    expect(result.rows[0]).toEqual({
      row: 2,
      title: "Footings",
      job: "B-2601 Warehouse 3",
      startDate: "2026-12-07",
      endDate: "2026-12-09",
      assignedTo: "Framing Crew",
      percentComplete: 0,
      phase: "Foundation",
      notes: null,
    });
  });

  it("works out the end date from the duration, or uses the start date", () => {
    expect(result.rows[1]).toMatchObject({ endDate: "2026-12-15", percentComplete: 50 });
    expect(result.rows[2]).toMatchObject({ endDate: "2026-12-20", percentComplete: 100 });
  });

  it("reports rows without a start date", () => {
    expect(result.problems).toEqual([{ row: 5, message: "No start date (or it couldn't be read)" }]);
  });
});
