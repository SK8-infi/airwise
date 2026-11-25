/**
 * Live air quality from Open-Meteo (Copernicus CAMS data): free, keyless and global. The
 * server looks up the place, then its current and hourly PM2.5, PM10 and US AQI. Responses are
 * validated, cached for 30 minutes and never trusted blindly.
 */

import { z } from 'zod';
import { type Cache, createCache } from '../core/cache.ts';
import { AppError } from '../core/errors.ts';

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const TIMEOUT_MS = 8000;
const UNAVAILABLE = 'Live air-quality data is unavailable right now. Please try again shortly.';

const PlaceSchema = z.object({
  name: z.string(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  country: z.string().optional(),
  admin1: z.string().optional(),
  timezone: z.string().optional(),
});
const GeocodeSchema = z.object({ results: z.array(PlaceSchema).optional() });

const reading = z.number().nonnegative().nullable();
const AirSchema = z.object({
  timezone: z.string(),
  current: z.object({ time: z.string(), us_aqi: reading, pm2_5: reading, pm10: reading }),
  hourly: z.object({
    time: z.array(z.string()),
    pm2_5: z.array(reading),
    us_aqi: z.array(reading),
  }),
});

/** A place found by the geocoder. */
export type Place = { name: string; latitude: number; longitude: number };

/** One hour of the forecast: local time, PM2.5 in µg/m³ and US AQI. */
export type Hour = { time: string; pm25: number; aqi: number };

/** Live air for a place: the current reading and the hourly forecast. */
export type AirReport = {
  place: string;
  timezone: string;
  current: { time: string; aqi: number; pm25: number; pm10: number | null };
  hourly: Hour[];
};

async function getJson(request: typeof globalThis.fetch, url: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await request(url, {
    headers: { Accept: 'application/json' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
  return response.json();
}

async function locate(
  request: typeof globalThis.fetch,
  location: string,
  signal?: AbortSignal,
): Promise<Place & { label: string }> {
  const params = new URLSearchParams({
    name: location,
    count: '1',
    language: 'en',
    format: 'json',
  });
  const { results } = GeocodeSchema.parse(
    await getJson(request, `${GEOCODING_URL}?${params}`, signal),
  );
  const place = results?.[0];
  if (!place) {
    throw new AppError(422, 'We could not find that place.', {
      fields: { location: 'We could not find that place. Try a nearby city.' },
    });
  }
  const label = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
  return { ...place, label };
}

async function measure(
  request: typeof globalThis.fetch,
  place: Place & { label: string },
  signal?: AbortSignal,
): Promise<AirReport> {
  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: 'us_aqi,pm2_5,pm10',
    hourly: 'pm2_5,us_aqi',
    timezone: 'auto',
    forecast_days: '2',
  });
  const air = AirSchema.parse(await getJson(request, `${AIR_QUALITY_URL}?${params}`, signal));
  const hourly = air.hourly.time
    .map((time, i) => ({ time, pm25: air.hourly.pm2_5[i], aqi: air.hourly.us_aqi[i] }))
    .filter((hour): hour is Hour => hour.pm25 !== null && hour.aqi !== null);
  const { current } = air;
  if (current.us_aqi === null || current.pm2_5 === null || hourly.length === 0) {
    throw new Error('Open-Meteo returned no readings for this place');
  }
  return {
    place: place.label,
    timezone: air.timezone,
    current: { time: current.time, aqi: current.us_aqi, pm25: current.pm2_5, pm10: current.pm10 },
    hourly,
  };
}

/** Live air quality for a place, as the planner uses it. */
export interface AirClient {
  report(location: string, options?: { signal?: AbortSignal }): Promise<AirReport>;
}

/** The HTTP client and cache the air client uses (test doubles in tests). */
export interface AirClientOptions {
  fetch?: typeof globalThis.fetch;
  cache?: Cache<AirReport>;
}

/** Creates the air client the planner uses. */
export function createAirClient({
  fetch: request = globalThis.fetch,
  cache = createCache({ maxEntries: 200, ttlMs: 30 * 60_000 }),
}: AirClientOptions = {}): AirClient {
  return {
    /**
     * Finds the place and its live air quality. Unknown places become a field error; any
     * other failure becomes a user-safe 503 with the cause kept for the logs.
     */
    async report(location, { signal } = {}) {
      const key = location.trim().toLowerCase();
      const cached = cache.get(key);
      if (cached) return cached;
      try {
        const report = await measure(request, await locate(request, location, signal), signal);
        cache.set(key, report);
        return report;
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError(503, UNAVAILABLE, { cause: error });
      }
    },
  };
}
