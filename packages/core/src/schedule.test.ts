import { describe, expect, it } from "vitest";
import {
  ALL_DAYS,
  MON_TO_SAT,
  ScheduleError,
  WorkCalendar,
  crashSchedule,
  criticalPath,
  finishAtProbability,
  finishProbability,
  formatPredecessors,
  normalCdf,
  parsePredecessors,
  pertAnalysis,
  pertEstimate,
  workDaysFromMask,
  workDaysToMask,
  type ActivityInput,
} from "./schedule";

// 2026-12-07 is a Monday.
describe("WorkCalendar", () => {
  it("counts Monday to Friday by default and skips weekends", () => {
    const cal = new WorkCalendar("2026-12-07");
    expect(cal.date(0)).toBe("2026-12-07");
    expect(cal.date(4)).toBe("2026-12-11"); // Friday
    expect(cal.date(5)).toBe("2026-12-14"); // next Monday
    expect(cal.indexOnOrAfter("2026-12-12")).toBe(5); // Saturday → Monday
    expect(cal.indexOnOrBefore("2026-12-12")).toBe(4); // Saturday → Friday
  });

  it("skips holidays and lost (rain) days", () => {
    const cal = new WorkCalendar("2026-12-21", { holidays: ["2026-12-25"], lostDays: ["2026-12-22"] });
    expect(cal.date(0)).toBe("2026-12-21");
    expect(cal.date(1)).toBe("2026-12-23");
    expect(cal.date(3)).toBe("2026-12-28");
    expect(cal.isClosedDay("2026-12-22")).toBe(true);
    expect(cal.isClosedDay("2026-12-26")).toBe(false); // just a weekend
  });

  it("supports six- and seven-day weeks", () => {
    expect(new WorkCalendar("2026-12-07", { workDays: MON_TO_SAT }).date(5)).toBe("2026-12-12");
    expect(new WorkCalendar("2026-12-07", { workDays: ALL_DAYS }).date(6)).toBe("2026-12-13");
  });

  it("counts work days between dates and gives activity spans", () => {
    const cal = new WorkCalendar("2026-12-07");
    expect(cal.workDaysBetween("2026-12-07", "2026-12-18")).toBe(10);
    expect(cal.workDaysBetween("2026-12-12", "2026-12-13")).toBe(0);
    expect(cal.span(3, 6)).toEqual({ start: "2026-12-10", finish: "2026-12-14" });
    expect(cal.span(3, 3)).toEqual({ start: "2026-12-10", finish: "2026-12-10" }); // milestone
  });

  it("converts work-day masks", () => {
    expect(workDaysToMask([1, 2, 3, 4, 5])).toBe(62);
    expect(workDaysFromMask(126)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(workDaysFromMask(0)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("parsePredecessors", () => {
  it("reads row numbers, link types and lags", () => {
    expect(parsePredecessors("3, 5SS+2  7ff-1;9sf").refs).toEqual([
      { row: 3, type: "FS", lag: 0 },
      { row: 5, type: "SS", lag: 2 },
      { row: 7, type: "FF", lag: -1 },
      { row: 9, type: "SF", lag: 0 },
    ]);
  });

  it("explains mistakes", () => {
    const { refs, errors } = parsePredecessors("3, abc, 3");
    expect(refs).toHaveLength(1);
    expect(errors).toHaveLength(2);
  });

  it("writes them back the same way", () => {
    expect(formatPredecessors(parsePredecessors("3, 5SS+2, 7FS-1").refs)).toBe("3, 5SS+2, 7FS-1");
  });
});

const fs = (id: string, lag = 0) => ({ predecessorId: id, type: "FS" as const, lag });

describe("criticalPath", () => {
  // Classic house-dig style network:
  //   A excavate (3) → B footings (2) → D foundation walls (4) → F backfill (1)
  //   A → C utilities stub-out (2) → F
  //   E permit inspection (0, milestone) after B
  const net: ActivityInput[] = [
    { id: "A", duration: 3 },
    { id: "B", duration: 2, predecessors: [fs("A")] },
    { id: "C", duration: 2, predecessors: [fs("A")] },
    { id: "D", duration: 4, predecessors: [fs("B")] },
    { id: "E", duration: 0, predecessors: [fs("B")] },
    { id: "F", duration: 1, predecessors: [fs("D"), fs("C")] },
  ];

  it("finds early dates, float and the critical path", () => {
    const r = criticalPath(net);
    expect(r.finish).toBe(10);
    const get = (id: string) => r.activities.get(id)!;
    expect([get("A").es, get("A").ef]).toEqual([0, 3]);
    expect([get("D").es, get("D").ef]).toEqual([5, 9]);
    expect([get("F").es, get("F").ef]).toEqual([9, 10]);
    expect(get("C").totalFloat).toBe(4);
    expect(get("C").freeFloat).toBe(4);
    expect(get("E").totalFloat).toBe(5);
    expect(["A", "B", "C", "D", "E", "F"].filter((id) => get(id).critical)).toEqual(["A", "B", "D", "F"]);
  });

  it("handles lag, lead and every link type", () => {
    const r = criticalPath([
      { id: "A", duration: 5 },
      { id: "B", duration: 3, predecessors: [{ predecessorId: "A", type: "SS", lag: 2 }] },
      { id: "C", duration: 2, predecessors: [{ predecessorId: "A", type: "FF", lag: 1 }] },
      { id: "D", duration: 4, predecessors: [fs("B", -1)] },
      { id: "E", duration: 2, predecessors: [{ predecessorId: "D", type: "SF", lag: 3 }] },
    ]);
    const get = (id: string) => r.activities.get(id)!;
    expect([get("B").es, get("B").ef]).toEqual([2, 5]); // starts 2 days after A starts
    expect([get("C").es, get("C").ef]).toEqual([4, 6]); // finishes 1 day after A finishes
    expect([get("D").es, get("D").ef]).toEqual([4, 8]); // 1-day lead on B
    expect([get("E").es, get("E").ef]).toEqual([5, 7]); // finishes 3 days after D starts
    expect(r.finish).toBe(8);
  });

  it("respects 'not before' dates", () => {
    const r = criticalPath([{ id: "A", duration: 2 }, { id: "B", duration: 2, notBefore: 6, predecessors: [fs("A")] }]);
    expect(r.activities.get("B")!.es).toBe(6);
    expect(r.activities.get("A")!.totalFloat).toBe(4);
  });

  it("uses progress and today's date", () => {
    const r = criticalPath(
      [
        { id: "A", duration: 3, actualStart: 0, actualFinish: 3 }, // took 4 days
        { id: "B", duration: 4, actualStart: 4, percentComplete: 50, predecessors: [fs("A")] },
        { id: "C", duration: 2, predecessors: [fs("B")] },
        { id: "D", duration: 1 }, // not started, no links: can't be in the past
      ],
      { dataDate: 7 },
    );
    const get = (id: string) => r.activities.get(id)!;
    expect(get("A")).toMatchObject({ status: "done", es: 0, ef: 4, critical: false });
    expect(get("B")).toMatchObject({ status: "in_progress", remaining: 2, es: 4, ef: 9 });
    expect([get("C").es, get("C").ef]).toEqual([9, 11]);
    expect(get("D").es).toBe(7);
  });

  it("shows negative float when the job can't make its required finish", () => {
    const r = criticalPath([{ id: "A", duration: 5 }, { id: "B", duration: 5, predecessors: [fs("A")] }], { finishBy: 8 });
    expect(r.activities.get("B")!.totalFloat).toBe(-2);
    expect(r.activities.get("A")!.critical).toBe(true);
  });

  it("refuses loops", () => {
    expect(() =>
      criticalPath([
        { id: "A", duration: 1, predecessors: [fs("B")] },
        { id: "B", duration: 1, predecessors: [fs("A")] },
      ]),
    ).toThrow(ScheduleError);
  });
});

describe("crashSchedule", () => {
  //   A (4) → C (3) → D (2)      A-C-D = 9 days (critical)
  //   B (6) ────────→ D          B-D   = 8 days
  const net: ActivityInput[] = [
    { id: "A", duration: 4 },
    { id: "B", duration: 6 },
    { id: "C", duration: 3, predecessors: [fs("A")] },
    { id: "D", duration: 2, predecessors: [fs("B"), fs("C")] },
  ];
  const options = [
    { id: "A", crashDuration: 2, costPerDay: 100 },
    { id: "B", crashDuration: 4, costPerDay: 200 },
    { id: "C", crashDuration: 2, costPerDay: 50 },
    { id: "D", crashDuration: 1, costPerDay: 300 },
  ];

  it("shortens the cheapest critical activity first", () => {
    const r = crashSchedule(net, options, 8);
    expect(r.startFinish).toBe(9);
    expect(r.steps).toEqual([{ finish: 8, shortened: ["C"], cost: 50, totalCost: 50 }]);
    expect(r.durations.get("C")).toBe(2);
    expect(r.reachedTarget).toBe(true);
  });

  it("shortens parallel critical paths together, at the lowest cost", () => {
    // Day 2 costs 300 either way (D alone, or A + B); day 3 and 4 then cost 300 each.
    expect(crashSchedule(net, options, 7).totalCost).toBe(350);
    const r = crashSchedule(net, options, 5);
    expect(r.finish).toBe(5);
    expect(r.totalCost).toBe(950);
    const check = criticalPath(net.map((a) => ({ ...a, duration: r.durations.get(a.id)! })));
    expect(check.finish).toBe(5);
  });

  it("stops when nothing more can be shortened", () => {
    const r = crashSchedule(net, options, 3);
    expect(r.reachedTarget).toBe(false);
    expect(r.finish).toBe(5);
    expect(r.stopReason).toMatch(/can't be shortened/);
  });

  it("never shortens activities without a crash cost or already started", () => {
    const r = crashSchedule(
      [{ id: "A", duration: 4, actualStart: 0 }, { id: "B", duration: 3, predecessors: [fs("A")] }],
      [{ id: "A", crashDuration: 1, costPerDay: 1 }],
      5,
      { dataDate: 1 },
    );
    expect(r.steps).toHaveLength(0);
    expect(r.reachedTarget).toBe(false);
  });
});

describe("PERT", () => {
  it("weights the likely estimate", () => {
    expect(pertEstimate({ optimistic: 2, likely: 4, pessimistic: 12 })).toEqual({ mean: 5, variance: (10 / 6) ** 2 });
  });

  it("gives the chance of finishing by a date", () => {
    const net: ActivityInput[] = [
      { id: "A", duration: 4 },
      { id: "B", duration: 3, predecessors: [fs("A")] },
      { id: "C", duration: 1 }, // short side path
    ];
    const pert = pertAnalysis(
      net,
      new Map([
        ["A", { optimistic: 2, likely: 4, pessimistic: 12 }], // mean 5, sd 10/6
        ["B", { optimistic: 2, likely: 3, pessimistic: 4 }], // mean 3, sd 1/3
      ]),
    );
    expect(pert.expectedFinish).toBeCloseTo(8);
    expect(pert.path).toEqual(["A", "B"]);
    expect(pert.stdDev).toBeCloseTo(Math.sqrt((10 / 6) ** 2 + (1 / 3) ** 2));
    expect(finishProbability(pert, 8)).toBeCloseTo(0.5);
    expect(finishProbability(pert, 10)).toBeGreaterThan(0.85);
    expect(finishAtProbability(pert, 0.5)).toBe(8);
    expect(finishAtProbability(pert, 0.9)).toBe(11);
  });

  it("has a standard normal curve", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.6449)).toBeCloseTo(0.95, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
  });
});
