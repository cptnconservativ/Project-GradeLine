/**
 * Location helpers for clock-in GPS stamps and job geofences.
 *
 * GPS is only recorded while someone is clocked in (clock-in and clock-out
 * stamps). These helpers just measure distances; they never track anyone.
 */

export interface LatLng {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_M = 6_371_000;
const METERS_PER_MILE = 1609.344;

/** Straight-line distance between two points in meters (haversine formula). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type SiteCheck =
  | { kind: "no_location" } // the phone gave no GPS stamp
  | { kind: "no_site" } // the job has no map location set
  | { kind: "on_site"; meters: number }
  | { kind: "off_site"; meters: number };

/**
 * Was a GPS stamp inside the job's geofence? Used to flag punches on the
 * timesheet approval screen. Accuracy slack (the phone's reported error, capped
 * at 200 m) is added so a fuzzy fix at the edge isn't flagged.
 */
export function checkSite(
  stamp: (LatLng & { accuracyMeters?: number | null }) | null,
  site: (LatLng & { radiusMeters: number }) | null,
): SiteCheck {
  if (!stamp) return { kind: "no_location" };
  if (!site) return { kind: "no_site" };
  const meters = distanceMeters(stamp, site);
  const slack = Math.min(stamp.accuracyMeters ?? 0, 200);
  return meters <= site.radiusMeters + slack ? { kind: "on_site", meters } : { kind: "off_site", meters };
}

/** "350 ft" under a tenth of a mile, otherwise "2.4 mi". */
export function formatDistance(meters: number): string {
  const miles = meters / METERS_PER_MILE;
  if (miles < 0.1) return `${Math.round(meters * 3.28084)} ft`;
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
}
