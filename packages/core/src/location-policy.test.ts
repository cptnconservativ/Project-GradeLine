import { describe, expect, it } from "vitest";
import { LOCATION_POLICY } from "./location-policy";

describe("location policy", () => {
  it("has a version, so a change asks everyone to agree again", () => {
    expect(LOCATION_POLICY.version).toMatch(/^\d{4}-\d{2}-/);
  });

  it("says plainly that nothing is recorded off the clock", () => {
    const text = [LOCATION_POLICY.summary, ...LOCATION_POLICY.sections.flatMap((s) => s.points)].join(" ");
    expect(text).toMatch(/never tracks you off the clock/i);
    expect(text).toMatch(/clock in/i);
    expect(text).toMatch(/clock out/i);
  });

  it("has no empty sections", () => {
    for (const section of LOCATION_POLICY.sections) {
      expect(section.heading.trim()).not.toBe("");
      expect(section.points.length).toBeGreaterThan(0);
    }
  });
});
