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

const inRange = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Reads a job's map location from what the office pastes in:
 *  - coordinates: "43.4813, -96.7893", "43.4813 -96.7893", "43.4813° N, 96.7893° W"
 *  - a Google Maps link (…/@43.48,-96.78,17z, ?q=43.48,-96.78, …!3d43.48!4d-96.78)
 *  - an Apple Maps link (?ll=43.48,-96.78 or ?q=…)
 * Returns null if no location can be found. Street addresses are not looked up
 * (that would send customer addresses to an outside service).
 */
export function parseLocation(text: string): LatLng | null {
  const raw = text.trim();
  if (!raw) return null;
  let s = raw;
  try {
    s = decodeURIComponent(raw);
  } catch {
    // Not URL-encoded: use as typed.
  }
  const num = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const found = (lat: number, lng: number) => (inRange(lat, lng) ? { latitude: round6(lat), longitude: round6(lng) } : null);

  // Google's place marker is the most exact point in a link: !3d<lat>!4d<lng>.
  const place = s.match(new RegExp(String.raw`!3d${num}!4d${num}`));
  if (place) return found(Number(place[1]), Number(place[2]));
  // Map center in a Google link: /@<lat>,<lng>,<zoom>
  const at = s.match(new RegExp(String.raw`@${num},${num}`));
  if (at) return found(Number(at[1]), Number(at[2]));
  // ?q= / query= / ll= / sll= / daddr=
  const param = s.match(new RegExp(String.raw`[?&](?:q|query|ll|sll|daddr|center)=${num},\s*${num}`));
  if (param) return found(Number(param[1]), Number(param[2]));

  // Degrees with N/S/E/W: 43.4813° N, 96.7893° W
  const hemi = s.match(/(\d{1,3}(?:\.\d+)?)\s*°?\s*([NS])[\s,]+(\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])/i);
  if (hemi) {
    const lat = Number(hemi[1]) * (hemi[2]!.toUpperCase() === "S" ? -1 : 1);
    const lng = Number(hemi[3]) * (hemi[4]!.toUpperCase() === "W" ? -1 : 1);
    return found(lat, lng);
  }
  // Plain "lat, lng" or "lat lng" (the whole text, so a street number isn't mistaken for one).
  const plain = s.match(new RegExp(String.raw`^\(?\s*${num}\s*[,\s]\s*${num}\s*\)?$`));
  if (plain) return found(Number(plain[1]), Number(plain[2]));
  return null;
}

/** "43.4813, -96.7893" */
export function formatLocation(point: LatLng): string {
  return `${point.latitude.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}, ${point.longitude.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;
}

export const FEET_PER_METER = 3.28084;
