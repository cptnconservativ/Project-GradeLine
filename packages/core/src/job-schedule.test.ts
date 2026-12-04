import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSchedule, type ItemRow, type LinkRow, type ScheduleJob } from "./job-schedule";

const job: ScheduleJob = {
  id: "j1",
  companyId: "c1",
  number: "P-1",
  name: "Demo job",
  workDaysMask: null,
  companyWorkDaysMask: 0b0111110, // Mon–Fri
  scheduleStart: "2026-12-07", // a Monday
  finishBy: null,
  baselineSavedAt: null,
  timeZone: "America/Chicago",
  company: { name: "Demo", short_name: "D", color: "#000" },
};

const item = (id: string, title: string, duration: number): ItemRow => ({
  id,
  title,
  phase: null,
  assigned_to: null,
  start_date: null,
  end_date: null,
  duration_days: duration,
  optimistic_days: null,
  pessimistic_days: null,
  percent_complete: 0,
  actual_start: null,
  actual_finish: null,
  baseline_start: null,
  baseline_finish: null,
  sort_order: 0,
  notes: null,
  source: "manual",
  created_at: "2026-12-01T00:00:00Z",
});

const link = (from: string, to: string): LinkRow => ({
  id: `${from}-${to}`,
  predecessor_id: from,
  successor_id: to,
  link_type: "FS",
  lag_days: 0,
});

describe("buildSchedule", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T15:00:00Z")); // Friday before the start
  });
  afterEach(() => vi.useRealTimers());

  const base = {
    links: [] as LinkRow[],
    holidays: [] as { day: string; name: string }[],
    lostDays: [] as { id: string; day: string; reason: string }[],
    crash: new Map(),
    canSeeCosts: false,
  };

  it("chains work days, skipping weekends, and marks the critical path", () => {
    const s = buildSchedule({
      ...base,
      job,
      items: [item("a", "Strip topsoil", 3), item("b", "Excavate", 4), item("c", "Seed", 1)],
      links: [link("a", "b")],
    });
    const [a, b, c] = s.activities;
    expect([a!.start, a!.finish]).toEqual(["2026-12-07", "2026-12-09"]);
    expect([b!.start, b!.finish]).toEqual(["2026-12-10", "2026-12-15"]); // over the weekend
    expect(a!.critical && b!.critical).toBe(true);
    expect(c!.critical).toBe(false);
    expect(c!.totalFloat).toBe(6);
    expect(s.finish).toBe("2026-12-15");
    expect(b!.predecessorText).toBe("1");
    expect(s.loopError).toBeNull();
  });

  it("pushes work past rain days and holidays", () => {
    const s = buildSchedule({
      ...base,
      job,
      items: [item("a", "Pour", 2)],
      holidays: [{ day: "2026-12-07", name: "Holiday" }],
      lostDays: [{ id: "r1", day: "2026-12-08", reason: "Rain" }],
    });
    expect([s.activities[0]!.start, s.activities[0]!.finish]).toEqual(["2026-12-09", "2026-12-10"]);
  });

  it("reports a loop instead of failing", () => {
    const s = buildSchedule({
      ...base,
      job,
      items: [item("a", "A", 1), item("b", "B", 1)],
      links: [link("a", "b"), link("b", "a")],
    });
    expect(s.loopError).toMatch(/rows 1, 2|rows 2, 1/);
    expect(s.activities).toHaveLength(2);
  });
});
