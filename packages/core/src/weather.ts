/**
 * Weather for a daily log, from the U.S. National Weather Service
 * (api.weather.gov): free, no key, and covers South Dakota.
 *
 * Looked up at the JOB's map location (never the phone's), so it works for
 * a log written after clocking out without recording anyone's location.
 *
 * Three calls:
 *   1. /points/{lat},{lon}  -> nearest forecast office and its stations
 *   2. latest observation at the nearest station (current conditions)
 *   3. the forecast (today's high, tonight's low, chance of rain or snow)
 * Observations from small stations often have missing values; everything
 * here copes with nulls.
 */

export interface WeatherSnapshot {
  source: "National Weather Service";
  /** Town the NWS names for the point, e.g. "Sioux Falls, SD". */
  place: string | null;
  /** Station the conditions came from, e.g. "KFSD Sioux Falls Regional Airport". */
  station: string | null;
  /** When the station observed it (ISO time). */
  observedAt: string | null;
  conditions: string | null;
  temperatureF: number | null;
  windMph: number | null;
  windGustMph: number | null;
  /** Compass direction the wind comes from, e.g. "NW". */
  windFrom: string | null;
  humidityPct: number | null;
  precipLastHourIn: number | null;
  /** From the forecast for the day of the log. */
  highF: number | null;
  lowF: number | null;
  forecast: string | null;
  precipChancePct: number | null;
}

export class WeatherError extends Error {}

const BASE = "https://api.weather.gov";

type Json = Record<string, unknown>;
type Measured = { value?: number | null; unitCode?: string } | null | undefined;

const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

const round = (v: number | null, digits = 0) => (v === null ? null : Math.round(v * 10 ** digits) / 10 ** digits);

function celsiusToF(m: Measured): number | null {
  const v = num(m?.value);
  if (v === null) return null;
  return m?.unitCode?.endsWith("degF") ? round(v) : round((v * 9) / 5 + 32);
}

function speedToMph(m: Measured): number | null {
  const v = num(m?.value);
  if (v === null) return null;
  const unit = m?.unitCode ?? "";
  if (unit.endsWith("m_s-1")) return round(v * 2.23694);
  if (unit.endsWith("mi_h-1")) return round(v);
  return round(v * 0.621371); // km/h, the usual
}

function mmToInches(m: Measured): number | null {
  const v = num(m?.value);
  if (v === null) return null;
  return round(v / 25.4, 2);
}

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

export function compassFromDegrees(degrees: number | null): string | null {
  if (degrees === null) return null;
  const i = Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16;
  return COMPASS[i] ?? null;
}

/** What the /points answer tells us: where to look next. */
export interface PointInfo {
  forecastUrl: string | null;
  stationsUrl: string | null;
  place: string | null;
}

export function readPoint(body: unknown): PointInfo {
  const props = obj(obj(body).properties);
  const rel = obj(obj(props.relativeLocation).properties);
  const city = str(rel.city);
  const state = str(rel.state);
  return {
    forecastUrl: str(props.forecast),
    stationsUrl: str(props.observationStations),
    place: city ? (state ? `${city}, ${state}` : city) : null,
  };
}

/** Station ids from the stations list, nearest first (the order NWS gives). */
export function readStations(body: unknown): { id: string; name: string | null }[] {
  const features = obj(body).features;
  if (!Array.isArray(features)) return [];
  return features
    .map((f) => obj(obj(f).properties))
    .map((p) => ({ id: str(p.stationIdentifier) ?? "", name: str(p.name) }))
    .filter((s) => s.id);
}

export type Observation = Pick<
  WeatherSnapshot,
  "observedAt" | "conditions" | "temperatureF" | "windMph" | "windGustMph" | "windFrom" | "humidityPct" | "precipLastHourIn"
>;

export function readObservation(body: unknown): Observation {
  const p = obj(obj(body).properties);
  const m = (k: string) => obj(p[k]) as Measured;
  return {
    observedAt: str(p.timestamp),
    conditions: str(p.textDescription),
    temperatureF: celsiusToF(m("temperature")),
    windMph: speedToMph(m("windSpeed")),
    windGustMph: speedToMph(m("windGust")),
    windFrom: compassFromDegrees(num(m("windDirection")?.value)),
    humidityPct: round(num(m("relativeHumidity")?.value)),
    precipLastHourIn: mmToInches(m("precipitationLastHour")),
  };
}

export type ForecastPart = Pick<WeatherSnapshot, "highF" | "lowF" | "forecast" | "precipChancePct">;

/**
 * The forecast periods for one date (YYYY-MM-DD, local to the job): the
 * daytime period gives the high and the short forecast, the night the low.
 * Late in the day NWS drops "Today", so "Tonight" alone still gives the low.
 */
export function readForecast(body: unknown, date: string): ForecastPart {
  const periods = obj(obj(body).properties).periods;
  const list = Array.isArray(periods) ? periods.map(obj) : [];
  const onDate = list.filter((p) => (str(p.startTime) ?? "").slice(0, 10) === date);
  const day = onDate.find((p) => p.isDaytime === true);
  const night = onDate.find((p) => p.isDaytime === false);
  const tempF = (p: Json | undefined) => {
    if (!p) return null;
    const t = num(p.temperature);
    if (t === null) return null;
    return str(p.temperatureUnit) === "C" ? round((t * 9) / 5 + 32) : t;
  };
  const chance = (p: Json | undefined) => num(obj(p?.probabilityOfPrecipitation).value);
  const main = day ?? night;
  const chances = [chance(day), chance(night)].filter((c): c is number => c !== null);
  return {
    highF: tempF(day),
    lowF: tempF(night),
    forecast: main ? str(main.shortForecast) : null,
    precipChancePct: chances.length ? Math.max(...chances) : null,
  };
}

/** One line for lists and the phone, e.g. "Light Snow, 28°F, wind NW 14 mph (gusts 25). High 31°F, low 12°F, 60% chance of precipitation." */
export function weatherSummary(w: WeatherSnapshot): string {
  const now: string[] = [];
  if (w.conditions) now.push(w.conditions);
  if (w.temperatureF !== null) now.push(`${w.temperatureF}°F`);
  if (w.windMph !== null) {
    let wind = w.windMph === 0 ? "calm" : `wind ${w.windFrom ? `${w.windFrom} ` : ""}${w.windMph} mph`;
    if (w.windGustMph !== null && w.windGustMph > w.windMph) wind += ` (gusts ${w.windGustMph})`;
    now.push(wind);
  }
  const day: string[] = [];
  if (w.highF !== null) day.push(`High ${w.highF}°F`);
  if (w.lowF !== null) day.push(`low ${w.lowF}°F`);
  if (w.precipChancePct !== null) day.push(`${w.precipChancePct}% chance of precipitation`);
  const parts = [now.join(", "), day.join(", ")].filter(Boolean);
  if (parts.length === 0) return w.forecast ?? "No weather reported";
  return parts.map((p) => p[0]!.toUpperCase() + p.slice(1)).join(". ") + ".";
}

/**
 * Looks up the weather at a job site for `date` (YYYY-MM-DD local). `fetchImpl`
 * is the platform's fetch (phone or server). NWS asks callers to identify
 * themselves with a User-Agent; browsers ignore it, which NWS accepts.
 */
export async function fetchJobWeather(
  latitude: number,
  longitude: number,
  date: string,
  fetchImpl: typeof fetch = fetch,
): Promise<WeatherSnapshot> {
  const get = async (url: string) => {
    let res: Response;
    try {
      res = await fetchImpl(url, { headers: { Accept: "application/geo+json", "User-Agent": "GradeLine (construction time app)" } });
    } catch {
      throw new WeatherError("Couldn't reach the weather service. Check your signal and try again.");
    }
    if (!res.ok) throw new WeatherError(`The weather service didn't answer (error ${res.status}). Try again in a minute.`);
    return (await res.json()) as unknown;
  };

  const point = readPoint(await get(`${BASE}/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`));
  if (!point.forecastUrl && !point.stationsUrl) throw new WeatherError("No weather service coverage at this job's location.");

  const [observation, forecast] = await Promise.all([
    (async () => {
      if (!point.stationsUrl) return { obs: null, station: null };
      const stations = readStations(await get(point.stationsUrl));
      // The nearest station sometimes has no recent report; try the next two.
      for (const s of stations.slice(0, 3)) {
        try {
          const obs = readObservation(await get(`${BASE}/stations/${s.id}/observations/latest`));
          if (obs.temperatureF !== null || obs.conditions) return { obs, station: s.name ? `${s.id} ${s.name}` : s.id };
        } catch {
          // next station
        }
      }
      return { obs: null, station: null };
    })(),
    point.forecastUrl ? get(point.forecastUrl).then((b) => readForecast(b, date)) : Promise.resolve(null),
  ]);

  const empty: Observation = {
    observedAt: null,
    conditions: null,
    temperatureF: null,
    windMph: null,
    windGustMph: null,
    windFrom: null,
    humidityPct: null,
    precipLastHourIn: null,
  };
  return {
    source: "National Weather Service",
    place: point.place,
    station: observation.station,
    ...(observation.obs ?? empty),
    highF: forecast?.highF ?? null,
    lowF: forecast?.lowF ?? null,
    forecast: forecast?.forecast ?? null,
    precipChancePct: forecast?.precipChancePct ?? null,
  };
}
