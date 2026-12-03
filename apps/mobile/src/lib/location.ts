import * as Location from 'expo-location';

/**
 * One GPS reading, taken only at the moment someone clocks in or out.
 * GradeLine never tracks location while people are off the clock.
 */
export interface LocationStamp {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

const TIMEOUT_MS = 10_000;

/**
 * Asks for permission (the first time) and reads the phone's position.
 * Returns null if permission is denied, GPS is off or it takes too long:
 * clocking in must never be blocked by GPS. The office sees a "no location"
 * flag instead.
 */
export async function getLocationStamp(): Promise<LocationStamp | null> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') return null;

    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS)),
    ]);
    if (!position) return null;

    return {
      latitude: round6(position.coords.latitude),
      longitude: round6(position.coords.longitude),
      accuracy: position.coords.accuracy == null ? null : Math.round(position.coords.accuracy * 10) / 10,
    };
  } catch {
    return null;
  }
}

// The database stores 6 decimal places (about 10 cm).
function round6(value: number) {
  return Math.round(value * 1e6) / 1e6;
}
