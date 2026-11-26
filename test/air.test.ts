import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAirClient } from '../src/air/client.ts';
import { createCache } from '../src/core/cache.ts';
import { AppError } from '../src/core/errors.ts';

const PLACE = {
  name: 'New Delhi',
  latitude: 28.62,
  longitude: 77.21,
  country: 'India',
  admin1: 'Delhi',
  timezone: 'Asia/Kolkata',
};
const AIR = {
  timezone: 'Asia/Kolkata',
  current: { time: '2026-11-24T08:00', us_aqi: 172, pm2_5: 61.5, pm10: 80 },
  hourly: {
    time: ['2026-11-24T08:00', '2026-11-24T09:00', '2026-11-24T10:00'],
    pm2_5: [61.5, null, 40],
    us_aqi: [172, 160, 120],
  },
};

/** A fetch double that answers geocoding and air-quality requests and records the URLs. */
function fakeFetch({
  geocode = { results: [PLACE] } as unknown,
  air = AIR as unknown,
  status = 200,
} = {}) {
  const urls: { url: string; init?: RequestInit }[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    urls.push({ url: String(url), init });
    const body = String(url).includes('geocoding') ? geocode : air;
    return { ok: status < 400, status, json: async () => body } as Response;
  };
  return { fetch: fetch as typeof globalThis.fetch, urls };
}

/** An air client around a fetch double, with its own cache. */
const client = (options: Parameters<typeof fakeFetch>[0] = {}) => {
  const fake = fakeFetch(options);
  return { ...fake, air: createAirClient({ fetch: fake.fetch, cache: createCache() }) };
};

describe('createAirClient', () => {
  it('looks up the place, then its current and hourly air quality', async () => {
    const { air, urls } = client();
    const report = await air.report('New Delhi');
    assert.deepEqual(report, {
      place: 'New Delhi, Delhi, India',
      timezone: 'Asia/Kolkata',
      current: { time: '2026-11-24T08:00', aqi: 172, pm25: 61.5, pm10: 80 },
      hourly: [
        { time: '2026-11-24T08:00', pm25: 61.5, aqi: 172 },
        { time: '2026-11-24T10:00', pm25: 40, aqi: 120 },
      ],
    });
    const [geocode, quality] = urls.map(({ url }) => new URL(url));
    assert.equal(geocode?.host, 'geocoding-api.open-meteo.com');
    assert.equal(geocode?.searchParams.get('name'), 'New Delhi');
    assert.equal(quality?.host, 'air-quality-api.open-meteo.com');
    assert.equal(quality?.searchParams.get('latitude'), '28.62');
    assert.equal(quality?.searchParams.get('hourly'), 'pm2_5,us_aqi');
    assert.ok(urls[0]?.init?.signal instanceof AbortSignal, 'every request has a deadline');
  });

  it('reuses a recent report for the same place, ignoring case and spaces', async () => {
    const { air, urls } = client();
    await air.report('New Delhi');
    await air.report('  new delhi ');
    assert.equal(urls.length, 2, 'one geocoding and one air-quality request in total');
  });

  it('labels places by name alone when the region is unknown', async () => {
    const { air } = client({
      geocode: { results: [{ name: 'Lisbon', latitude: 38.7, longitude: -9.1 }] },
    });
    assert.equal((await air.report('Lisbon')).place, 'Lisbon');
  });

  it('reports an unknown place as a field error', async () => {
    const { air } = client({ geocode: {} });
    await assert.rejects(air.report('Qwxyzzz'), {
      name: 'AppError',
      status: 422,
      fields: { location: 'We could not find that place. Try a nearby city.' },
    });
  });

  it('turns upstream failures into a safe 503 and keeps the cause', async () => {
    const failures = [
      client({ status: 500 }).air,
      client({ air: { ...AIR, current: { ...AIR.current, us_aqi: null } } }).air,
      client({ air: { ...AIR, hourly: { time: [], pm2_5: [], us_aqi: [] } } }).air,
      client({ air: { nonsense: true } }).air,
    ];
    for (const air of failures) {
      await assert.rejects(air.report('New Delhi'), (error) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.status, 503);
        assert.match(error.message, /Live air-quality data is unavailable/);
        assert.ok(error.cause);
        return true;
      });
    }
  });

  it('passes the caller’s abort signal along with its own deadline', async () => {
    const { air, urls } = client();
    const caller = new AbortController();
    await air.report('New Delhi', { signal: caller.signal });
    caller.abort();
    assert.equal(urls[0]?.init?.signal?.aborted, true);
  });

  it('defaults to the global fetch and a shared cache', () => {
    assert.equal(typeof createAirClient().report, 'function');
  });
});
