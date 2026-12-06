import { describe, expect, it } from "vitest";
import {
  compassFromDegrees,
  fetchJobWeather,
  readForecast,
  readObservation,
  readPoint,
  readStations,
  weatherSummary,
  WeatherError,
} from "./weather";

// Shaped like api.weather.gov answers (values made up).
const POINT = {
  properties: {
    forecast: "https://api.weather.gov/gridpoints/FSD/100,50/forecast",
    observationStations: "https://api.weather.gov/gridpoints/FSD/100,50/stations",
    relativeLocation: { properties: { city: "Sioux Falls", state: "SD" } },
  },
};
const STATIONS = {
  features: [
    { properties: { stationIdentifier: "KXXX", name: "Quiet Station" } },
    { properties: { stationIdentifier: "KFSD", name: "Sioux Falls Regional Airport" } },
  ],
};
const EMPTY_OBS = { properties: { timestamp: "2026-12-07T15:00:00+00:00", textDescription: "", temperature: { value: null, unitCode: "wmoUnit:degC" } } };
const OBS = {
  properties: {
    timestamp: "2026-12-07T15:52:00+00:00",
    textDescription: "Light Snow",
    temperature: { value: -2.2, unitCode: "wmoUnit:degC" },
    windSpeed: { value: 22.3, unitCode: "wmoUnit:km_h-1" },
    windGust: { value: 40.7, unitCode: "wmoUnit:km_h-1" },
    windDirection: { value: 320, unitCode: "wmoUnit:degree_(angle)" },
    relativeHumidity: { value: 85.4, unitCode: "wmoUnit:percent" },
    precipitationLastHour: { value: 1.3, unitCode: "wmoUnit:mm" },
  },
};
const FORECAST = {
  properties: {
    periods: [
      { startTime: "2026-12-07T06:00:00-06:00", isDaytime: true, temperature: 31, temperatureUnit: "F", shortForecast: "Light Snow Likely", probabilityOfPrecipitation: { value: 60 } },
      { startTime: "2026-12-07T18:00:00-06:00", isDaytime: false, temperature: 12, temperatureUnit: "F", shortForecast: "Chance Light Snow", probabilityOfPrecipitation: { value: 30 } },
      { startTime: "2026-12-08T06:00:00-06:00", isDaytime: true, temperature: 25, temperatureUnit: "F", shortForecast: "Sunny", probabilityOfPrecipitation: { value: null } },
    ],
  },
};

describe("reading weather service answers", () => {
  it("reads where to look next and the town", () => {
    expect(readPoint(POINT)).toEqual({
      forecastUrl: POINT.properties.forecast,
      stationsUrl: POINT.properties.observationStations,
      place: "Sioux Falls, SD",
    });
    expect(readPoint({})).toEqual({ forecastUrl: null, stationsUrl: null, place: null });
  });

  it("lists stations nearest first", () => {
    expect(readStations(STATIONS).map((s) => s.id)).toEqual(["KXXX", "KFSD"]);
    expect(readStations({ features: "nope" })).toEqual([]);
  });

  it("converts an observation to °F, mph and inches", () => {
    expect(readObservation(OBS)).toEqual({
      observedAt: "2026-12-07T15:52:00+00:00",
      conditions: "Light Snow",
      temperatureF: 28,
      windMph: 14,
      windGustMph: 25,
      windFrom: "NW",
      humidityPct: 85,
      precipLastHourIn: 0.05,
    });
  });

  it("copes with missing values", () => {
    const o = readObservation(EMPTY_OBS);
    expect(o.temperatureF).toBeNull();
    expect(o.conditions).toBeNull();
    expect(o.windFrom).toBeNull();
  });

  it("takes the day's high, the night's low and the higher chance of precipitation", () => {
    expect(readForecast(FORECAST, "2026-12-07")).toEqual({ highF: 31, lowF: 12, forecast: "Light Snow Likely", precipChancePct: 60 });
  });

  it("late in the day, uses tonight alone", () => {
    const tonightOnly = { properties: { periods: FORECAST.properties.periods.slice(1) } };
    expect(readForecast(tonightOnly, "2026-12-07")).toEqual({ highF: null, lowF: 12, forecast: "Chance Light Snow", precipChancePct: 30 });
  });

  it("names compass directions", () => {
    expect(compassFromDegrees(0)).toBe("N");
    expect(compassFromDegrees(359)).toBe("N");
    expect(compassFromDegrees(180)).toBe("S");
    expect(compassFromDegrees(247)).toBe("WSW");
    expect(compassFromDegrees(null)).toBeNull();
  });
});

describe("looking up a job's weather", () => {
  function fakeFetch(routes: Record<string, unknown>, status = 200): typeof fetch {
    return (async (input: string | URL | Request) => {
      const url = String(input);
      const key = Object.keys(routes).find((k) => url.endsWith(k));
      if (!key) return new Response("not found", { status: 404 });
      return new Response(JSON.stringify(routes[key]), { status });
    }) as typeof fetch;
  }

  it("skips a station with no report and builds the summary", async () => {
    const w = await fetchJobWeather(
      43.5446,
      -96.7311,
      "2026-12-07",
      fakeFetch({
        "/points/43.5446,-96.7311": POINT,
        "/stations": STATIONS,
        "/stations/KXXX/observations/latest": EMPTY_OBS,
        "/stations/KFSD/observations/latest": OBS,
        "/forecast": FORECAST,
      }),
    );
    expect(w.station).toBe("KFSD Sioux Falls Regional Airport");
    expect(w.place).toBe("Sioux Falls, SD");
    expect(weatherSummary(w)).toBe(
      "Light Snow, 28°F, wind NW 14 mph (gusts 25). High 31°F, low 12°F, 60% chance of precipitation.",
    );
  });

  it("explains a failure in plain words", async () => {
    await expect(fetchJobWeather(43.5, -96.7, "2026-12-07", fakeFetch({}, 500))).rejects.toBeInstanceOf(WeatherError);
    const offline = (async () => {
      throw new TypeError("Network request failed");
    }) as typeof fetch;
    await expect(fetchJobWeather(43.5, -96.7, "2026-12-07", offline)).rejects.toThrow(/signal/);
  });
});

describe("weather summary", () => {
  it("says calm and skips missing parts", () => {
    expect(
      weatherSummary({
        source: "National Weather Service",
        place: null,
        station: null,
        observedAt: null,
        conditions: "Clear",
        temperatureF: 50,
        windMph: 0,
        windGustMph: null,
        windFrom: null,
        humidityPct: null,
        precipLastHourIn: null,
        highF: null,
        lowF: null,
        forecast: null,
        precipChancePct: null,
      }),
    ).toBe("Clear, 50°F, calm.");
  });
});
