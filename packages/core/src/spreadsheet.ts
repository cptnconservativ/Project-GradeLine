/**
 * Generic helpers for importing spreadsheets (CSV or Excel) exported from
 * other tools, e.g. Buildertrend.
 *
 * Every importer works in three steps:
 *  1. turn the file into rows of cells (CSV here; Excel in the web app),
 *  2. find the header row and match columns to the fields we need
 *     (automatically, by common header names; the person can correct it),
 *  3. read each row into a clean record, collecting problems row by row
 *     instead of failing the whole file.
 */

export type Cell = string | number | boolean | Date | null | undefined;

export interface FieldSpec<K extends string = string> {
  key: K;
  /** Shown to the person when they pick a column. */
  label: string;
  /** Header names that mean this field (compared after normalizing). */
  synonyms: string[];
  required?: boolean;
}

export type ColumnMapping<K extends string = string> = Record<K, number | null>;

export interface RowProblem {
  /** 1-based row number as the person sees it in Excel. */
  row: number;
  message: string;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Parses CSV text (quoted fields, doubled quotes, CRLF, BOM). Row i is spreadsheet row i + 1. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^﻿/, "");

  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Blank rows are kept so row numbers match what the person sees in Excel.
  return rows;
}

// ---------------------------------------------------------------------------
// Headers and column mapping
// ---------------------------------------------------------------------------

/** "Clock-In Time:" → "clock in time". */
export function normalizeHeader(value: Cell): string {
  return cellText(value)
    .toLowerCase()
    .replace(/[_\-/:.#()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Finds the header row: the row (within the first 20) that matches the most
 * field names. Exports often start with a title or date-range line.
 */
export function findHeaderRow(rows: Cell[][], fields: FieldSpec[]): number {
  let best = -1;
  let bestScore = 0;
  rows.slice(0, 20).forEach((row, index) => {
    const headers = row.map(normalizeHeader);
    const score = fields.filter((f) => f.synonyms.some((syn) => headers.includes(syn))).length;
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return bestScore >= 2 ? best : -1;
}

/**
 * Matches columns to fields by header name. Exact synonym matches win; then
 * a header that starts with a synonym ("Clock In (local)"). Each column is
 * used at most once.
 */
export function autoMapColumns<K extends string>(header: Cell[], fields: FieldSpec<K>[]): ColumnMapping<K> {
  const headers = header.map(normalizeHeader);
  const used = new Set<number>();
  const mapping = {} as ColumnMapping<K>;

  const pick = (field: FieldSpec<K>, test: (h: string, syn: string) => boolean) => {
    for (const syn of field.synonyms) {
      const index = headers.findIndex((h, i) => !used.has(i) && h !== "" && test(h, syn));
      if (index >= 0) return index;
    }
    return null;
  };

  for (const field of fields) mapping[field.key] = null;
  for (const field of fields) {
    const index = pick(field, (h, syn) => h === syn);
    if (index !== null) {
      mapping[field.key] = index;
      used.add(index);
    }
  }
  for (const field of fields) {
    if (mapping[field.key] !== null) continue;
    const index = pick(field, (h, syn) => syn.length >= 4 && h.startsWith(`${syn} `));
    if (index !== null) {
      mapping[field.key] = index;
      used.add(index);
    }
  }
  return mapping;
}

export function missingRequired<K extends string>(mapping: ColumnMapping<K>, fields: FieldSpec<K>[]): FieldSpec<K>[] {
  return fields.filter((f) => f.required && mapping[f.key] === null);
}

// ---------------------------------------------------------------------------
// Cell values
// ---------------------------------------------------------------------------

export function cellText(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Excel stores dates and times without a time zone. Spreadsheet libraries
 * hand them over as Date objects whose UTC fields hold the wall-clock values,
 * so those fields are read directly. Time-only cells use Excel's 1899-12-30
 * base date.
 */
function wallClockFromDate(raw: Date): { date: string | null; time: string | null } {
  // Excel stores times as fractions of a day, so 7:00 can arrive as 6:59:59.999.
  const d = roundToMinute(raw);
  const hasDate = d.getUTCFullYear() > 1900;
  const hasTime = d.getUTCHours() + d.getUTCMinutes() + d.getUTCSeconds() > 0;
  return {
    date: hasDate ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` : null,
    time: hasTime || !hasDate ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : null,
  };
}

function roundToMinute(d: Date): Date {
  return new Date(Math.round(d.getTime() / 60_000) * 60_000);
}

/** Excel serial day number (e.g. 46357.29) → wall clock. */
function wallClockFromSerial(n: number): { date: string | null; time: string | null } {
  const ms = Math.round(n * 86_400_000) + Date.UTC(1899, 11, 30);
  return wallClockFromDate(new Date(ms));
}

/**
 * Reads a date and/or time from a cell, as wall-clock values.
 * Accepts: Date objects, Excel serial numbers, "12/1/2026", "12/01/26",
 * "2026-12-01", "Dec 1, 2026", "Tue, Dec 1, 2026", "7:00 AM", "07:00",
 * "12/1/2026 7:05 PM", "2026-12-01T07:00".
 */
export function parseWallClock(value: Cell): { date: string | null; time: string | null } {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? { date: null, time: null } : wallClockFromDate(value);
  }
  if (typeof value === "number") return wallClockFromSerial(value);
  const text = cellText(value).replace(/\s+/g, " ");
  if (!text) return { date: null, time: null };

  let date: string | null = null;
  let rest = text;

  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(rest);
  if (m) {
    date = `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
    rest = rest.replace(m[0], " ");
  } else if ((m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(rest))) {
    const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    date = `${year}-${pad(Number(m[1]))}-${pad(Number(m[2]))}`;
    rest = rest.replace(m[0], " ");
  } else if ((m = /([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(rest))) {
    const month = MONTHS[m[1]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[1]!.slice(0, 3).toLowerCase()];
    if (month) {
      date = `${m[3]}-${pad(month)}-${pad(Number(m[2]))}`;
      rest = rest.replace(m[0], " ");
    }
  }

  let time: string | null = null;
  const t = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?/.exec(rest.replace("T", " "));
  if (t) {
    let hour = Number(t[1]);
    const minute = Number(t[2]);
    const meridiem = t[3]?.toLowerCase().replace(/\./g, "");
    if (meridiem === "pm" && hour < 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
    if (hour < 24 && minute < 60) time = `${pad(hour)}:${pad(minute)}`;
  } else {
    const short = /\b(\d{1,2})\s*([AaPp])\.?[Mm]\.?\b/.exec(rest);
    if (short) {
      let hour = Number(short[1]);
      if (short[2]!.toLowerCase() === "p" && hour < 12) hour += 12;
      if (short[2]!.toLowerCase() === "a" && hour === 12) hour = 0;
      time = `${pad(hour)}:00`;
    }
  }

  if (date && !isValidDate(date)) date = null;
  return { date, time };
}

function isValidDate(iso: string): boolean {
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

/**
 * Reads a duration in minutes. `defaultUnit` says what a plain number means:
 * hours for "Total Hours" columns, minutes for "Break" columns.
 * Accepts "8:30", "8.5", "8h 30m", "8 hrs", "30 min", "1 hr 15 min", Excel
 * time cells (Date or fraction of a day when it has a colon format).
 */
export function parseDurationMinutes(value: Cell, defaultUnit: "hours" | "minutes"): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const d = roundToMinute(value);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(defaultUnit === "hours" ? value * 60 : value);
  }
  const text = value.toString().trim().toLowerCase();
  if (!text || text === "-" || text === "--") return null;

  const colon = /^(\d+):(\d{2})(?::\d{2})?$/.exec(text);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);

  const hours = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/.exec(text);
  const minutes = /(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/.exec(text);
  if (hours || minutes) {
    return Math.round((hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0));
  }

  const plain = /^\d+(?:\.\d+)?$/.exec(text.replace(/,/g, ""));
  if (plain) {
    const n = Number(plain[0]);
    return Math.round(defaultUnit === "hours" ? n * 60 : n);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Name matching (people, jobs, cost codes)
// ---------------------------------------------------------------------------

/** "Smith, John A." → "john a smith"; "P-2601 Prairie View" → "p 2601 prairie view". */
export function normalizeName(value: string): string {
  let text = value.trim();
  const lastFirst = /^([^,]+),\s*([^,]+)$/.exec(text);
  if (lastFirst && !/\d/.test(text)) text = `${lastFirst[2]} ${lastFirst[1]}`;
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export interface MatchCandidate {
  id: string;
  /** Names this record is known by (e.g. full name, QuickBooks name, job number + name). */
  names: string[];
}

/**
 * Finds the record a name from another system refers to:
 *  1. a remembered mapping from an earlier import,
 *  2. an exact match on any of the candidate's names (after normalizing),
 *  3. for jobs/cost codes: a code at the start of the text ("P-2601 …", "04-100 …").
 * Returns null when there's no single clear match; the person picks.
 */
export function matchName(
  source: string,
  candidates: MatchCandidate[],
  remembered?: Map<string, string>,
): string | null {
  const key = normalizeName(source);
  if (!key) return null;
  const known = remembered?.get(key);
  if (known && candidates.some((c) => c.id === known)) return known;

  const exact = candidates.filter((c) => c.names.some((n) => normalizeName(n) === key));
  if (exact.length === 1) return exact[0]!.id;

  const code = /^([a-z]*\s?\d[\d\s]*)\b/.exec(key)?.[1]?.trim();
  if (code) {
    const byCode = candidates.filter((c) => c.names.some((n) => normalizeName(n) === code));
    if (byCode.length === 1) return byCode[0]!.id;
  }
  return null;
}
