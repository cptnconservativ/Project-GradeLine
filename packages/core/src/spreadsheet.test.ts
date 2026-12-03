import { describe, expect, it } from "vitest";
import {
  autoMapColumns,
  findHeaderRow,
  matchName,
  normalizeName,
  parseCsv,
  parseDurationMinutes,
  parseWallClock,
  type FieldSpec,
} from "./spreadsheet";

describe("parseCsv", () => {
  it("handles quotes, commas, doubled quotes, CRLF and a BOM, keeping blank rows", () => {
    const text = '﻿Name,Notes\r\n"Smith, Sam","He said ""hi"""\r\n\r\nLee,plain\n';
    expect(parseCsv(text)).toEqual([
      ["Name", "Notes"],
      ["Smith, Sam", 'He said "hi"'],
      [""],
      ["Lee", "plain"],
    ]);
  });

  it("keeps line breaks inside quotes", () => {
    expect(parseCsv('a,"line1\nline2"')).toEqual([["a", "line1\nline2"]]);
  });
});

const fields: FieldSpec<"employee" | "job" | "clockIn" | "costCode">[] = [
  { key: "employee", label: "Employee", synonyms: ["user", "employee"] },
  { key: "job", label: "Job", synonyms: ["job", "job name"] },
  { key: "clockIn", label: "Clock in", synonyms: ["clock in", "start"] },
  { key: "costCode", label: "Cost code", synonyms: ["cost code"] },
];

describe("findHeaderRow / autoMapColumns", () => {
  it("skips title lines and finds the header", () => {
    const rows = [["Time Clock Export"], ["11/29/2026 - 12/05/2026"], ["User", "Job Name", "Clock-In:", "Other"], ["Sam", "P-2601", "7:00"]];
    expect(findHeaderRow(rows, fields)).toBe(2);
  });

  it("returns -1 when no row looks like a header", () => {
    expect(findHeaderRow([["a", "b"], ["c", "d"]], fields)).toBe(-1);
  });

  it("maps columns by name, exact matches first, then prefixes", () => {
    const header = ["Notes", "Clock In (Local)", "Job", "User", "Cost Code Title"];
    expect(autoMapColumns(header, fields)).toEqual({ employee: 3, job: 2, clockIn: 1, costCode: 4 });
  });

  it("leaves unknown fields unmapped", () => {
    expect(autoMapColumns(["User", "Job"], fields).clockIn).toBeNull();
  });
});

describe("parseWallClock", () => {
  it("reads US dates with times", () => {
    expect(parseWallClock("12/1/2026 7:05 PM")).toEqual({ date: "2026-12-01", time: "19:05" });
    expect(parseWallClock("12/01/26 12:15 am")).toEqual({ date: "2026-12-01", time: "00:15" });
  });

  it("reads ISO and month-name dates", () => {
    expect(parseWallClock("2026-12-01T07:00")).toEqual({ date: "2026-12-01", time: "07:00" });
    expect(parseWallClock("Tue, Dec 1, 2026")).toEqual({ date: "2026-12-01", time: null });
    expect(parseWallClock("September 30, 2026")).toEqual({ date: "2026-09-30", time: null });
  });

  it("reads times alone", () => {
    expect(parseWallClock("7:00 AM")).toEqual({ date: null, time: "07:00" });
    expect(parseWallClock("6pm")).toEqual({ date: null, time: "18:00" });
    expect(parseWallClock("16:45")).toEqual({ date: null, time: "16:45" });
  });

  it("reads Excel Date cells (wall clock stored in UTC fields)", () => {
    expect(parseWallClock(new Date(Date.UTC(2026, 11, 1, 7, 30)))).toEqual({ date: "2026-12-01", time: "07:30" });
    expect(parseWallClock(new Date(Date.UTC(2026, 11, 1)))).toEqual({ date: "2026-12-01", time: null });
    expect(parseWallClock(new Date(Date.UTC(1899, 11, 30, 16, 0)))).toEqual({ date: null, time: "16:00" });
  });

  it("rounds Excel's floating-point times to the nearest minute", () => {
    expect(parseWallClock(new Date("2026-11-30T06:59:59.999Z"))).toEqual({ date: "2026-11-30", time: "07:00" });
    expect(parseDurationMinutes(new Date("1899-12-30T00:29:59.999Z"), "minutes")).toBe(30);
  });

  it("reads Excel serial numbers", () => {
    // 46357 = 2026-12-01; .3125 of a day = 7:30
    expect(parseWallClock(46357.3125)).toEqual({ date: "2026-12-01", time: "07:30" });
  });

  it("rejects impossible dates and blanks", () => {
    expect(parseWallClock("13/45/2026").date).toBeNull();
    expect(parseWallClock("")).toEqual({ date: null, time: null });
  });
});

describe("parseDurationMinutes", () => {
  it("reads h:mm and decimals", () => {
    expect(parseDurationMinutes("8:30", "hours")).toBe(510);
    expect(parseDurationMinutes("8.5", "hours")).toBe(510);
    expect(parseDurationMinutes(8.25, "hours")).toBe(495);
  });

  it("treats plain break numbers as minutes", () => {
    expect(parseDurationMinutes("30", "minutes")).toBe(30);
    expect(parseDurationMinutes(45, "minutes")).toBe(45);
  });

  it("reads words", () => {
    expect(parseDurationMinutes("1 hr 15 min", "minutes")).toBe(75);
    expect(parseDurationMinutes("8h 30m", "hours")).toBe(510);
    expect(parseDurationMinutes("30 mins", "hours")).toBe(30);
  });

  it("returns null for blanks and junk", () => {
    expect(parseDurationMinutes("", "hours")).toBeNull();
    expect(parseDurationMinutes("-", "hours")).toBeNull();
    expect(parseDurationMinutes("n/a", "hours")).toBeNull();
  });
});

describe("normalizeName / matchName", () => {
  it("normalizes Last, First and punctuation", () => {
    expect(normalizeName("Operator, Sam")).toBe("sam operator");
    expect(normalizeName("  P-2601  Prairie View ")).toBe("p 2601 prairie view");
  });

  const people = [
    { id: "sam", names: ["Sam Operator", "Operator, Sam"] },
    { id: "luis", names: ["Luis Foreman"] },
  ];

  it("matches people by name in either order", () => {
    expect(matchName("Operator, Sam", people)).toBe("sam");
    expect(matchName("SAM OPERATOR", people)).toBe("sam");
    expect(matchName("Someone Else", people)).toBeNull();
  });

  it("uses a remembered mapping first", () => {
    const remembered = new Map([["sammy o", "sam"]]);
    expect(matchName("Sammy O", people, remembered)).toBe("sam");
  });

  it("matches jobs and cost codes by a leading code", () => {
    const jobs = [
      { id: "j1", names: ["P-2601", "P-2601 Prairie View Subdivision Phase 2"] },
      { id: "j2", names: ["P-2602", "Lot 14 Prairie View: house dig"] },
    ];
    expect(matchName("P-2601 Prairie View Ph 2", jobs)).toBe("j1");
    expect(matchName("Lot 14 Prairie View: house dig", jobs)).toBe("j2");
    const codes = [{ id: "c1", names: ["04-100", "Sanitary sewer main"] }];
    expect(matchName("04-100 Sanitary Sewer", codes)).toBe("c1");
  });

  it("does not guess when two records share a name", () => {
    const dupes = [
      { id: "a", names: ["Chris Smith"] },
      { id: "b", names: ["Chris Smith"] },
    ];
    expect(matchName("Chris Smith", dupes)).toBeNull();
  });
});
