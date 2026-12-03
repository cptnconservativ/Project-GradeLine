import { describe, expect, it } from "vitest";
import { checkSite, distanceMeters, formatDistance } from "./geo";

// Fake job sites near Sioux Falls (same as the demo data).
const prairieView = { latitude: 43.4812, longitude: -96.7894 };
const warehouse3 = { latitude: 43.5981, longitude: -96.7162 };

describe("distanceMeters", () => {
  it("is zero for the same point", () => {
    expect(distanceMeters(prairieView, prairieView)).toBe(0);
  });

  it("measures about 14.4 km between the two demo sites", () => {
    const d = distanceMeters(prairieView, warehouse3);
    expect(d).toBeGreaterThan(14_000);
    expect(d).toBeLessThan(14_800);
  });

  it("measures one degree of latitude as about 111 km", () => {
    const d = distanceMeters({ latitude: 43, longitude: -96 }, { latitude: 44, longitude: -96 });
    expect(Math.round(d / 1000)).toBe(111);
  });
});

describe("checkSite", () => {
  const site = { ...prairieView, radiusMeters: 400 };

  it("flags a missing GPS stamp", () => {
    expect(checkSite(null, site)).toEqual({ kind: "no_location" });
  });

  it("can't check a job with no map location", () => {
    expect(checkSite(prairieView, null)).toEqual({ kind: "no_site" });
  });

  it("is on site inside the geofence", () => {
    const stamp = { latitude: 43.4830, longitude: -96.7894 }; // ~200 m north
    expect(checkSite(stamp, site).kind).toBe("on_site");
  });

  it("is off site well outside the geofence", () => {
    expect(checkSite(warehouse3, site).kind).toBe("off_site");
  });

  it("gives a fuzzy fix at the edge the benefit of the doubt", () => {
    const stamp = { latitude: 43.4862, longitude: -96.7894 }; // ~556 m north
    expect(checkSite(stamp, site).kind).toBe("off_site");
    expect(checkSite({ ...stamp, accuracyMeters: 180 }, site).kind).toBe("on_site");
  });
});

describe("formatDistance", () => {
  it("uses feet for short distances", () => {
    expect(formatDistance(100)).toBe("328 ft");
  });

  it("uses miles for longer distances", () => {
    expect(formatDistance(3862)).toBe("2.4 mi");
    expect(formatDistance(40_000)).toBe("25 mi");
  });
});
