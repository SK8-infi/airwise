import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { categoryOf, describeAir, nextDay, WHO_PM25_24H, windows } from '../src/air/exposure.js';
import { airReport } from './helpers.js';

describe('categoryOf', () => {
  it('follows the US EPA AQI bands at their boundaries', () => {
    const bands = [0, 50, 51, 100, 101, 150, 151, 200, 201, 300, 301, 999].map(
      (aqi) => categoryOf(aqi).key,
    );
    assert.deepEqual(bands, [
      'good',
      'good',
      'moderate',
      'moderate',
      'sensitive',
      'sensitive',
      'unhealthy',
      'unhealthy',
      'very_unhealthy',
      'very_unhealthy',
      'hazardous',
      'hazardous',
    ]);
    assert.equal(categoryOf(172).label, 'Unhealthy');
  });
});

describe('nextDay', () => {
  it('starts at the current hour and covers 24 hours', () => {
    const hours = nextDay(airReport().hourly, '2026-11-24T08:30');
    assert.equal(hours.length, 24);
    assert.equal(hours[0]?.time, '2026-11-24T08:00');
    assert.equal(hours.at(-1)?.time, '2026-11-25T07:00');
  });

  it('starts at the beginning when the current hour is before the forecast', () => {
    assert.equal(nextDay(airReport().hourly, '2026-11-01T00:00')[0]?.time, '2026-11-24T00:00');
  });
});

describe('windows', () => {
  it('finds the cleanest and dirtiest 3-hour windows during waking hours', () => {
    const result = windows(nextDay(airReport().hourly, '2026-11-24T00:00'));
    assert.deepEqual(result, {
      cleanest: { day: '2026-11-24', from: '13:00', to: '16:00', pm25: 38 },
      dirtiest: { day: '2026-11-24', from: '19:00', to: '22:00', pm25: 98 },
      cut: 61,
      ugPerHour: 60,
    });
  });

  it('returns null when no window starts during waking hours', () => {
    const night = airReport().hourly.slice(0, 5); // 00:00 to 04:00
    assert.equal(windows(night), null);
  });

  it('reports no cut when the air is perfectly clean', () => {
    const clean = airReport()
      .hourly.slice(6, 12)
      .map((hour) => ({ ...hour, pm25: 0 }));
    assert.equal(windows(clean)?.cut, 0);
  });
});

describe('describeAir', () => {
  it('summarises the reading, the guideline multiple, mask advice and the next day', () => {
    const air = describeAir(airReport());
    assert.equal(air.place, 'New Delhi, National Capital Territory of Delhi, India');
    assert.equal(air.aqi, 172);
    assert.deepEqual(air.category, { key: 'unhealthy', label: 'Unhealthy' });
    assert.equal(air.whoMultiple, Math.round((61.5 / WHO_PM25_24H) * 10) / 10);
    assert.match(air.mask, /N95 or FFP2/);
    assert.equal(air.pm10, 80.2);
    assert.equal(air.hours.length, 24);
    assert.equal(air.hours[0]?.category, categoryOf(air.hours[0]?.aqi ?? 0).key);
    assert.equal(air.windows?.cleanest.from, '13:00');
  });

  it('keeps a missing PM10 reading as null', () => {
    const report = airReport({
      current: { time: '2026-11-24T08:00', aqi: 40, pm25: 8, pm10: null },
    });
    const air = describeAir(report);
    assert.equal(air.pm10, null);
    assert.match(air.mask, /No mask needed/);
  });
});
