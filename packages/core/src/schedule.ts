import { addDays, weekdayOf } from "./time";

/**
 * Job scheduling: work-day calendar, critical path method (CPM), crashing
 * (cheapest way to finish sooner) and PERT (chance of finishing by a date).
 *
 * Everything runs in "work-day numbers": day 0 is the first work day of the
 * schedule, day 1 the next work day, and so on (weekends, holidays and rain
 * days are skipped). An activity that starts on day `es` and lasts `d` work
 * days occupies days es … es+d-1; its `ef` is es+d (the first day after it).
 * A milestone has d = 0.
 */

// ---------------------------------------------------------------------------
// Work-day calendar
// ---------------------------------------------------------------------------

export interface WorkCalendarOptions {
  /** Days of the week that are work days (0 = Sunday … 6 = Saturday). Default Mon–Fri. */
  workDays?: readonly number[];
  /** Company holidays, "YYYY-MM-DD". */
  holidays?: Iterable<string>;
  /** Days lost on this job (rain, mud, frozen ground), "YYYY-MM-DD". */
  lostDays?: Iterable<string>;
}

export const MON_TO_FRI = [1, 2, 3, 4, 5] as const;
export const MON_TO_SAT = [1, 2, 3, 4, 5, 6] as const;
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** Work-day bit masks as stored in the database (bit 0 = Sunday … bit 6 = Saturday). */
export function workDaysFromMask(mask: number): number[] {
  const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => (mask & (1 << d)) !== 0);
  return days.length > 0 ? days : [...MON_TO_FRI];
}

export function workDaysToMask(days: readonly number[]): number {
  return days.reduce((mask, d) => mask | (1 << d), 0);
}

const MAX_SPAN_DAYS = 365 * 30;

export class WorkCalendar {
  readonly anchor: string;
  private readonly weekdays: Set<number>;
  private readonly closed: Set<string>;
  private readonly days: string[] = [];
  private readonly indexByDate = new Map<string, number>();

  /** `anchor` is the earliest date the schedule can touch; work day 0 is the first work day on or after it. */
  constructor(anchor: string, options: WorkCalendarOptions = {}) {
    this.anchor = anchor;
    this.weekdays = new Set(options.workDays && options.workDays.length > 0 ? options.workDays : MON_TO_FRI);
    this.closed = new Set([...(options.holidays ?? []), ...(options.lostDays ?? [])]);
  }

  /** Is this a day people work on this job? */
  isWorkDay(date: string): boolean {
    return this.weekdays.has(weekdayOf(date)) && !this.closed.has(date);
  }

  /** Is this day closed because of a holiday or lost (rain) day, rather than a weekend? */
  isClosedDay(date: string): boolean {
    return this.closed.has(date);
  }

  private extendTo(index: number) {
    let cursor = this.days.length === 0 ? this.anchor : addDays(this.days[this.days.length - 1]!, 1);
    let guard = 0;
    while (this.days.length <= index) {
      if (this.isWorkDay(cursor)) {
        this.indexByDate.set(cursor, this.days.length);
        this.days.push(cursor);
      }
      cursor = addDays(cursor, 1);
      if (++guard > MAX_SPAN_DAYS) throw new Error("The schedule runs more than 30 years out. Check the dates.");
    }
  }

  private extendPast(date: string) {
    let guard = 0;
    while (this.days.length === 0 || this.days[this.days.length - 1]! < date) {
      this.extendTo(this.days.length);
      if (++guard > MAX_SPAN_DAYS) throw new Error("The schedule runs more than 30 years out. Check the dates.");
    }
  }

  /** The date of work day `index`. */
  date(index: number): string {
    if (index < 0) throw new Error(`Work day ${index} is before the schedule starts (${this.anchor}).`);
    const i = Math.floor(index);
    this.extendTo(i);
    return this.days[i]!;
  }

  /** Work day number of `date`, or of the next work day if it isn't one. */
  indexOnOrAfter(date: string): number {
    if (date < this.anchor) return 0;
    this.extendPast(date);
    const exact = this.indexByDate.get(date);
    if (exact !== undefined) return exact;
    return this.days.findIndex((d) => d > date);
  }

  /** Work day number of `date`, or of the previous work day if it isn't one (-1 if none). */
  indexOnOrBefore(date: string): number {
    if (date < this.anchor) return -1;
    return this.indexOnOrAfter(addDays(date, 1)) - 1;
  }

  /** Number of work days from `start` to `end`, both included. */
  workDaysBetween(start: string, end: string): number {
    if (end < start) return 0;
    return Math.max(0, this.indexOnOrBefore(end) - this.indexOnOrAfter(start) + 1);
  }

  /** First and last date of an activity occupying work days es … ef-1. */
  span(es: number, ef: number): { start: string; finish: string } {
    const start = this.date(es);
    return { start, finish: ef > es ? this.date(Math.ceil(ef) - 1) : start };
  }
}

// ---------------------------------------------------------------------------
// Predecessors ("3FS+2, 5SS")
// ---------------------------------------------------------------------------

export type LinkType = "FS" | "SS" | "FF" | "SF";

export const LINK_TYPES: Record<LinkType, string> = {
  FS: "Finish to start (starts after it finishes)",
  SS: "Start to start (starts once it has started)",
  FF: "Finish to finish (finishes once it has finished)",
  SF: "Start to finish",
};

export interface PredecessorRef {
  /** Row number of the predecessor in the schedule. */
  row: number;
  type: LinkType;
  /** Work days of lag (negative = lead). */
  lag: number;
}

/**
 * Reads predecessor text the way scheduling programs write it:
 * "3" (finish-to-start), "3FS+2", "5SS", "7FF-1", separated by commas or spaces.
 */
export function parsePredecessors(text: string): { refs: PredecessorRef[]; errors: string[] } {
  const refs: PredecessorRef[] = [];
  const errors: string[] = [];
  for (const raw of text.split(/[,;\s]+/).filter(Boolean)) {
    const match = /^#?(\d+)(FS|SS|FF|SF)?(?:([+-])(\d+)d?)?$/i.exec(raw.trim());
    if (!match) {
      errors.push(`"${raw}" isn't a predecessor. Use a row number, like 3, 3FS+2 or 5SS.`);
      continue;
    }
    const row = Number(match[1]);
    const type = (match[2]?.toUpperCase() ?? "FS") as LinkType;
    const lag = match[3] ? Number(match[4]) * (match[3] === "-" ? -1 : 1) : 0;
    if (refs.some((r) => r.row === row)) {
      errors.push(`Row ${row} is listed twice.`);
      continue;
    }
    refs.push({ row, type, lag });
  }
  return { refs, errors };
}

export function formatPredecessors(refs: readonly PredecessorRef[]): string {
  return refs
    .map((r) => {
      const type = r.type === "FS" && r.lag === 0 ? "" : r.type;
      const lag = r.lag === 0 ? "" : r.lag > 0 ? `+${r.lag}` : `${r.lag}`;
      return `${r.row}${type}${lag}`;
    })
    .join(", ");
}

// ---------------------------------------------------------------------------
// Critical path method
// ---------------------------------------------------------------------------

export interface ScheduleLink {
  predecessorId: string;
  type: LinkType;
  lag: number;
}

export interface ActivityInput {
  id: string;
  /** Planned work days (0 = milestone). */
  duration: number;
  predecessors?: readonly ScheduleLink[];
  /** Earliest work day it may start ("not before"). */
  notBefore?: number | null;
  /** Work day it actually started. */
  actualStart?: number | null;
  /** Last work day it actually worked (it is finished). */
  actualFinish?: number | null;
  percentComplete?: number | null;
}

export type ActivityStatus = "not_started" | "in_progress" | "done";

export interface ScheduledActivity {
  id: string;
  status: ActivityStatus;
  /** Work days still to go. */
  remaining: number;
  es: number;
  ef: number;
  ls: number;
  lf: number;
  /** Work days it can slip without delaying the job finish. */
  totalFloat: number;
  /** Work days it can slip without delaying anything after it. */
  freeFloat: number;
  critical: boolean;
}

export interface CpmOptions {
  /** Work day the job starts (default 0). */
  projectStart?: number;
  /** Today, as a work day: unfinished work can't be scheduled in the past. */
  dataDate?: number | null;
  /** Required finish (contract date) as a work-day `ef`; float is measured against it. */
  finishBy?: number | null;
}

export interface CpmResult {
  activities: Map<string, ScheduledActivity>;
  start: number;
  /** First work day after the last activity (the job's `ef`). */
  finish: number;
  /** Activity ids in schedule order. */
  order: string[];
}

export class ScheduleError extends Error {
  constructor(
    message: string,
    readonly ids: string[] = [],
  ) {
    super(message);
    this.name = "ScheduleError";
  }
}

const EPS = 1e-9;

function topoOrder(activities: readonly ActivityInput[]): string[] {
  const byId = new Map(activities.map((a) => [a.id, a]));
  const indegree = new Map<string, number>(activities.map((a) => [a.id, 0]));
  const successors = new Map<string, string[]>(activities.map((a) => [a.id, []]));
  for (const a of activities) {
    for (const link of a.predecessors ?? []) {
      if (!byId.has(link.predecessorId)) continue;
      if (link.predecessorId === a.id) throw new ScheduleError("An activity can't depend on itself.", [a.id]);
      indegree.set(a.id, indegree.get(a.id)! + 1);
      successors.get(link.predecessorId)!.push(a.id);
    }
  }
  const queue = activities.filter((a) => indegree.get(a.id) === 0).map((a) => a.id);
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    order.push(id);
    for (const s of successors.get(id)!) {
      indegree.set(s, indegree.get(s)! - 1);
      if (indegree.get(s) === 0) queue.push(s);
    }
  }
  if (order.length !== activities.length) {
    const loop = activities.filter((a) => !order.includes(a.id)).map((a) => a.id);
    throw new ScheduleError("These activities depend on each other in a loop. Remove one of the links.", loop);
  }
  return order;
}

/** Forward and backward pass: dates, float and the critical path. */
export function criticalPath(activities: readonly ActivityInput[], options: CpmOptions = {}): CpmResult {
  const start = options.projectStart ?? 0;
  const dataDate = options.dataDate ?? null;
  const byId = new Map(activities.map((a) => [a.id, a]));
  const order = topoOrder(activities);
  const result = new Map<string, ScheduledActivity>();
  const links = (a: ActivityInput) => (a.predecessors ?? []).filter((l) => byId.has(l.predecessorId));

  // Forward pass: earliest start and finish.
  for (const id of order) {
    const a = byId.get(id)!;
    const d = Math.max(0, a.duration);
    const pct = Math.min(100, Math.max(0, a.percentComplete ?? 0));
    let es: number;
    let ef: number;
    let status: ActivityStatus;
    let remaining: number;

    if (a.actualFinish !== null && a.actualFinish !== undefined) {
      status = "done";
      ef = a.actualFinish + 1;
      es = a.actualStart ?? Math.max(start, ef - d);
      remaining = 0;
    } else if ((a.actualStart !== null && a.actualStart !== undefined) || pct > 0) {
      status = "in_progress";
      remaining = Math.ceil(d * (1 - pct / 100) - EPS);
      es = a.actualStart ?? dataDate ?? start;
      ef = Math.max(dataDate ?? es + (d - remaining), es) + remaining;
    } else {
      status = "not_started";
      remaining = d;
      es = Math.max(start, a.notBefore ?? start, dataDate ?? start);
      for (const link of links(a)) {
        const p = result.get(link.predecessorId)!;
        es = Math.max(es, earliestStartFrom(link, p, d));
      }
      ef = es + d;
    }
    result.set(id, { id, status, remaining, es, ef, ls: 0, lf: 0, totalFloat: 0, freeFloat: 0, critical: false });
  }

  let finish = start;
  for (const s of result.values()) finish = Math.max(finish, s.ef);

  // Backward pass: latest start and finish.
  const successorLinks = new Map<string, { succ: string; link: ScheduleLink }[]>(order.map((id) => [id, []]));
  for (const a of activities) {
    for (const link of links(a)) successorLinks.get(link.predecessorId)!.push({ succ: a.id, link });
  }
  for (const id of [...order].reverse()) {
    const s = result.get(id)!;
    const span = s.ef - s.es;
    let lf = options.finishBy ?? finish;
    let freeFloat = finish - s.ef;
    for (const { succ, link } of successorLinks.get(id)!) {
      const n = result.get(succ)!;
      lf = Math.min(lf, latestFinishFrom(link, n, span));
      freeFloat = Math.min(freeFloat, freeFloatTo(link, s, n));
    }
    s.lf = lf;
    s.ls = lf - span;
    s.totalFloat = lf - s.ef;
    s.freeFloat = Math.max(0, freeFloat);
  }

  // Critical = the longest path: activities with the least float (zero, or
  // less than zero when the job is behind its required finish).
  let minFloat = Number.POSITIVE_INFINITY;
  for (const s of result.values()) if (s.status !== "done") minFloat = Math.min(minFloat, s.totalFloat);
  const threshold = Math.max(0, minFloat) + EPS;
  for (const s of result.values()) {
    s.critical = s.status !== "done" && s.totalFloat <= threshold;
    // Free float can never be more than total float.
    s.freeFloat = Math.max(0, Math.min(s.freeFloat, s.totalFloat));
  }

  return { activities: result, start, finish, order };
}

function earliestStartFrom(link: ScheduleLink, p: ScheduledActivity, d: number): number {
  switch (link.type) {
    case "FS":
      return p.ef + link.lag;
    case "SS":
      return p.es + link.lag;
    case "FF":
      return p.ef + link.lag - d;
    case "SF":
      return p.es + link.lag - d;
  }
}

function latestFinishFrom(link: ScheduleLink, n: ScheduledActivity, span: number): number {
  switch (link.type) {
    case "FS":
      return n.ls - link.lag;
    case "SS":
      return n.ls - link.lag + span;
    case "FF":
      return n.lf - link.lag;
    case "SF":
      return n.lf - link.lag + span;
  }
}

function freeFloatTo(link: ScheduleLink, p: ScheduledActivity, n: ScheduledActivity): number {
  if (n.status !== "not_started") return Number.POSITIVE_INFINITY;
  switch (link.type) {
    case "FS":
      return n.es - link.lag - p.ef;
    case "SS":
      return n.es - link.lag - p.es;
    case "FF":
      return n.ef - link.lag - p.ef;
    case "SF":
      return n.ef - link.lag - p.es;
  }
}

/** Is this link the one (or one of the ones) setting the successor's start? */
function isDriving(link: ScheduleLink, p: ScheduledActivity, n: ScheduledActivity): boolean {
  if (n.status !== "not_started") return false;
  return Math.abs(earliestStartFrom(link, p, n.ef - n.es) - n.es) <= EPS;
}

// ---------------------------------------------------------------------------
// Crashing: the cheapest way to finish sooner
// ---------------------------------------------------------------------------

export interface CrashOption {
  id: string;
  /** Shortest possible duration in work days (with overtime, another crew…). */
  crashDuration: number;
  /** Extra cost for each work day it is shortened. */
  costPerDay: number;
}

export interface CrashStep {
  /** The job's finish (`ef`) after this step. */
  finish: number;
  /** Activities shortened by one day in this step. */
  shortened: string[];
  cost: number;
  totalCost: number;
}

export interface CrashResult {
  steps: CrashStep[];
  /** New duration of every activity. */
  durations: Map<string, number>;
  startFinish: number;
  finish: number;
  totalCost: number;
  reachedTarget: boolean;
  /** Why it stopped short of the target, if it did. */
  stopReason: string | null;
}

const INF = 1e15;

/**
 * Shortens the schedule one work day at a time, each time choosing the
 * cheapest set of activities that shortens every critical path (a minimum
 * cut of the critical network), until the job finishes by `targetFinish`
 * (a work-day `ef`) or nothing more can be shortened. Only activities that
 * haven't started can be shortened.
 */
export function crashSchedule(
  activities: readonly ActivityInput[],
  options: readonly CrashOption[],
  targetFinish: number,
  cpm: CpmOptions = {},
): CrashResult {
  const crash = new Map(options.map((o) => [o.id, o]));
  const durations = new Map(activities.map((a) => [a.id, a.duration]));
  const withDurations = () => activities.map((a) => ({ ...a, duration: durations.get(a.id)! }));

  let schedule = criticalPath(withDurations(), { ...cpm, finishBy: null });
  const startFinish = schedule.finish;
  const steps: CrashStep[] = [];
  let totalCost = 0;
  let stopReason: string | null = null;

  while (schedule.finish > targetFinish + EPS) {
    const cut = minimumCut(activities, schedule, (id) => {
      const o = crash.get(id);
      const d = durations.get(id)!;
      if (!o || o.costPerDay < 0 || d - 1 < o.crashDuration - EPS || d < 1) return INF;
      return o.costPerDay;
    });
    if (cut.cost >= INF) {
      stopReason = "Every critical path has an activity that can't be shortened any more (already at its shortest, started, or no crash cost entered).";
      break;
    }
    for (const id of cut.ids) durations.set(id, durations.get(id)! - 1);
    const next = criticalPath(withDurations(), { ...cpm, finishBy: null });
    if (next.finish > schedule.finish - 1 + EPS) {
      for (const id of cut.ids) durations.set(id, durations.get(id)! + 1);
      stopReason = "Shortening further doesn't bring the finish in (the links between activities limit it).";
      break;
    }
    totalCost += cut.cost;
    steps.push({ finish: next.finish, shortened: cut.ids, cost: cut.cost, totalCost });
    schedule = next;
  }

  return {
    steps,
    durations,
    startFinish,
    finish: schedule.finish,
    totalCost,
    reachedTarget: schedule.finish <= targetFinish + EPS,
    stopReason,
  };
}

/**
 * Builds the network of critical activities (each split into a start and a
 * finish node; the edge between them costs `costOf` to shorten by one day)
 * joined by the links that drive the dates, and finds the cheapest cut.
 */
function minimumCut(
  activities: readonly ActivityInput[],
  schedule: CpmResult,
  costOf: (id: string) => number,
): { ids: string[]; cost: number } {
  const ids = schedule.order.filter((id) => schedule.activities.get(id)!.critical);
  const node = new Map<string, number>();
  ids.forEach((id, i) => node.set(id, i));
  const n = ids.length * 2 + 2;
  const source = n - 2;
  const sink = n - 1;
  const startNode = (id: string) => node.get(id)! * 2;
  const finishNode = (id: string) => node.get(id)! * 2 + 1;
  const cap: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const add = (from: number, to: number, c: number) => {
    cap[from]![to] = Math.min(INF, cap[from]![to]! + c);
  };

  const byId = new Map(activities.map((a) => [a.id, a]));
  for (const id of ids) {
    const s = schedule.activities.get(id)!;
    const a = byId.get(id)!;
    if (s.status === "not_started") {
      add(startNode(id), finishNode(id), costOf(id));
      // Starts at the job start, its "not before" date or today: nothing before it to shorten.
      const driven = (a.predecessors ?? []).some((l) => {
        const p = schedule.activities.get(l.predecessorId);
        return p && p.critical && isDriving(l, p, s);
      });
      if (!driven) add(source, startNode(id), INF);
    } else {
      // Already started: its dates are fixed by progress.
      add(source, finishNode(id), INF);
    }
    if (Math.abs(s.ef - schedule.finish) <= EPS) add(finishNode(id), sink, INF);
    for (const link of a.predecessors ?? []) {
      const p = schedule.activities.get(link.predecessorId);
      if (!p || !p.critical || !isDriving(link, p, s)) continue;
      const from = link.type === "FS" || link.type === "FF" ? finishNode(link.predecessorId) : startNode(link.predecessorId);
      const to = link.type === "FS" || link.type === "SS" ? startNode(id) : finishNode(id);
      add(from, to, INF);
    }
  }

  // Edmonds–Karp max flow; the reachable side of the residual graph is the cut.
  const flow = maxFlow(cap, source, sink);
  if (flow >= INF) return { ids: [], cost: INF };
  const reachable = new Array<boolean>(n).fill(false);
  const queue = [source];
  reachable[source] = true;
  while (queue.length > 0) {
    const u = queue.shift()!;
    for (let v = 0; v < n; v++) {
      if (!reachable[v] && cap[u]![v]! > EPS) {
        reachable[v] = true;
        queue.push(v);
      }
    }
  }
  const cutIds = ids.filter((id) => reachable[startNode(id)] && !reachable[finishNode(id)]);
  return { ids: cutIds, cost: cutIds.reduce((sum, id) => sum + costOf(id), 0) };
}

/** Max flow; leaves the residual capacities in `cap`. */
function maxFlow(cap: number[][], source: number, sink: number): number {
  const n = cap.length;
  let total = 0;
  for (;;) {
    const parent = new Array<number>(n).fill(-1);
    parent[source] = source;
    const queue = [source];
    while (queue.length > 0 && parent[sink] === -1) {
      const u = queue.shift()!;
      for (let v = 0; v < n; v++) {
        if (parent[v] === -1 && cap[u]![v]! > EPS) {
          parent[v] = u;
          queue.push(v);
        }
      }
    }
    if (parent[sink] === -1) return total;
    let bottleneck = INF;
    for (let v = sink; v !== source; v = parent[v]!) bottleneck = Math.min(bottleneck, cap[parent[v]!]![v]!);
    if (bottleneck >= INF) return INF;
    for (let v = sink; v !== source; v = parent[v]!) {
      const u = parent[v]!;
      cap[u]![v]! -= bottleneck;
      cap[v]![u]! += bottleneck;
    }
    total += bottleneck;
  }
}

// ---------------------------------------------------------------------------
// PERT: three-point estimates and the chance of finishing by a date
// ---------------------------------------------------------------------------

export interface ThreePointEstimate {
  optimistic: number;
  likely: number;
  pessimistic: number;
}

/** Expected duration (o + 4m + p) / 6 and its variance ((p - o) / 6)². */
export function pertEstimate({ optimistic, likely, pessimistic }: ThreePointEstimate) {
  const o = Math.min(optimistic, likely, pessimistic);
  const p = Math.max(optimistic, likely, pessimistic);
  return { mean: (o + 4 * likely + p) / 6, variance: ((p - o) / 6) ** 2 };
}

export interface PertResult {
  /** Expected finish (`ef`, may be a fraction of a day). */
  expectedFinish: number;
  /** Standard deviation of the finish, in work days. */
  stdDev: number;
  /** The critical path used (the one with the most uncertainty). */
  path: string[];
  schedule: CpmResult;
}

/**
 * Classic PERT: schedule with expected durations, then add up the variances
 * along the critical path. Activities without a range use their planned
 * duration with no uncertainty. (PERT tends to be a little optimistic when
 * several paths are nearly critical.)
 */
export function pertAnalysis(
  activities: readonly ActivityInput[],
  estimates: ReadonlyMap<string, ThreePointEstimate>,
  options: CpmOptions = {},
): PertResult {
  const stats = new Map<string, { mean: number; variance: number }>();
  for (const a of activities) {
    const e = estimates.get(a.id);
    stats.set(a.id, e ? pertEstimate(e) : { mean: a.duration, variance: 0 });
  }
  const schedule = criticalPath(
    activities.map((a) => ({ ...a, duration: stats.get(a.id)!.mean })),
    { ...options, finishBy: null },
  );

  // Most-uncertain chain of critical activities joined by driving links.
  const best = new Map<string, { variance: number; prev: string | null }>();
  const byId = new Map(activities.map((a) => [a.id, a]));
  for (const id of schedule.order) {
    const s = schedule.activities.get(id)!;
    if (!s.critical) continue;
    const own = s.status === "not_started" ? stats.get(id)!.variance : s.status === "in_progress" ? stats.get(id)!.variance * (s.remaining / Math.max(1, byId.get(id)!.duration)) : 0;
    let prev: string | null = null;
    let carried = 0;
    for (const link of byId.get(id)!.predecessors ?? []) {
      const p = schedule.activities.get(link.predecessorId);
      const pb = best.get(link.predecessorId);
      if (p && pb && isDriving(link, p, s) && pb.variance >= carried) {
        carried = pb.variance;
        prev = link.predecessorId;
      }
    }
    best.set(id, { variance: own + carried, prev });
  }
  let endId: string | null = null;
  for (const [id, b] of best) {
    const s = schedule.activities.get(id)!;
    if (Math.abs(s.ef - schedule.finish) <= EPS && (endId === null || b.variance > best.get(endId)!.variance)) endId = id;
  }
  const path: string[] = [];
  for (let id = endId; id; id = best.get(id)!.prev) path.unshift(id);

  return {
    expectedFinish: schedule.finish,
    stdDev: Math.sqrt(endId ? best.get(endId)!.variance : 0),
    path,
    schedule,
  };
}

/** Standard normal cumulative distribution. */
export function normalCdf(z: number): number {
  // Abramowitz & Stegun 7.1.26 (error under 1.5e-7).
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** Chance (0–1) the job finishes with `ef` at or before `finish`. */
export function finishProbability(pert: Pick<PertResult, "expectedFinish" | "stdDev">, finish: number): number {
  if (pert.stdDev < EPS) return finish + EPS >= pert.expectedFinish ? 1 : 0;
  return normalCdf((finish - pert.expectedFinish) / pert.stdDev);
}

/** The finish (`ef`, rounded up to a whole work day) with the given chance (e.g. 0.8) of being met. */
export function finishAtProbability(pert: Pick<PertResult, "expectedFinish" | "stdDev">, probability: number): number {
  let lo = -10;
  let hi = 10;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (normalCdf(mid) < probability) lo = mid;
    else hi = mid;
  }
  return Math.ceil(pert.expectedFinish + hi * pert.stdDev - EPS);
}
