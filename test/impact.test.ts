import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COMMUTE_FACTORS, type Impact, impactOf } from '../src/plan/impact.ts';
import { COMMUTES, SWAPS } from '../src/plan/schemas.ts';
import { validProfile } from './helpers.ts';

// 12 km each way, 5 days a week: 120 km a week by petrol car (0.16 kg CO2e per km).
/** A CO2 impact, the kind these commute swaps return. */
type Co2Impact = Extract<Impact, { kind: 'co2' }>;

const driver = validProfile();
const DEFRA = 'Published: UK DEFRA 2024 greenhouse gas conversion factors, rounded';

/** @param impact */
const co2Of = (impact: unknown) => {
  const { kind, kgPerWeek, kgPerYear, people } = impact as Co2Impact;
  return { kind, kgPerWeek, kgPerYear, people };
};

describe('impactOf', () => {
  it('computes weekly and yearly CO2 saved for commute swaps from the household’s trips', () => {
    assert.deepEqual(co2Of(impactOf('commute_metro', driver)), {
      kind: 'co2',
      kgPerWeek: 15.6,
      kgPerYear: 811,
      people: 1,
    });
    assert.deepEqual(co2Of(impactOf('commute_cycle_walk', driver)), {
      kind: 'co2',
      kgPerWeek: 19.2,
      kgPerYear: 998,
      people: 1,
    });
    assert.deepEqual(co2Of(impactOf('commute_carpool', driver)), {
      kind: 'co2',
      kgPerWeek: 9.6,
      kgPerYear: 499,
      people: 1,
    });
    assert.deepEqual(co2Of(impactOf('commute_remote_day', driver)), {
      kind: 'co2',
      kgPerWeek: 3.8,
      kgPerYear: 200,
      people: 1,
    });
  });

  it('shows its working and cites a published figure or a stated assumption for each factor', () => {
    const metro = impactOf('commute_metro', driver) as Co2Impact;
    assert.equal(
      metro.formula,
      '12 km × 2 trips × 5 days × (0.16 petrol car − 0.03 metro) kg/km = 15.6 kg CO₂ a week',
    );
    assert.deepEqual(metro.sources, [DEFRA, `${DEFRA} (light rail and tram)`]);
    const carpool = impactOf('commute_carpool', driver) as Co2Impact;
    assert.match(carpool.formula, /÷ 2 = 9\.6 kg/);
    assert.match(carpool.sources[1], /^Assumption: two people share/);
    for (const factor of Object.values(COMMUTE_FACTORS)) {
      assert.match(factor.source, /^(Published|Assumption|No )/, factor.label);
    }
  });

  it('scales a typical member’s saving to the whole community group', () => {
    const school = validProfile({ audience: 'school', people: 200 });
    const metro = impactOf('commute_metro', school) as Co2Impact;
    assert.deepEqual(co2Of(metro), {
      kind: 'co2',
      kgPerWeek: 3120,
      kgPerYear: 162240,
      people: 200,
    });
    assert.match(metro.formula, /= 15\.6 kg CO₂ a week, × 200 people = 3,120 kg a week$/);
  });

  it('drops commute swaps that would not help', () => {
    const rider = validProfile({ commute: 'metro' });
    assert.equal(impactOf('commute_metro', rider), null, 'already on the metro');
    assert.equal(impactOf('commute_carpool', rider), null, 'carpooling needs a car');
    assert.equal(impactOf('commute_carpool', validProfile({ commuteDays: 0 })), null);
    assert.equal(impactOf('commute_remote_day', validProfile({ commuteDays: 0 })), null);
    assert.equal(impactOf('commute_remote_day', validProfile({ commute: 'cycle_walk' })), null);
    assert.equal(impactOf('commute_bus', validProfile({ commute: 'none' })), null);
  });

  it('reports indoor smoke before and after fuel swaps, only when it falls', () => {
    const woodStove = validProfile({ cooking: 'biomass', heating: 'wood_coal' });
    const sources = ['WHO guidance on household air pollution'];
    assert.deepEqual(impactOf('cooking_lpg', woodStove), {
      kind: 'smoke',
      from: 'high',
      to: 'low',
      sources,
    });
    assert.deepEqual(impactOf('cooking_electric', woodStove), {
      kind: 'smoke',
      from: 'high',
      to: 'none',
      sources,
    });
    assert.deepEqual(impactOf('heating_electric', driver), {
      kind: 'smoke',
      from: 'high',
      to: 'none',
      sources,
    });
    assert.equal(impactOf('cooking_lpg', driver), null, 'already cooking on LPG');
    assert.equal(impactOf('heating_electric', validProfile({ heating: 'none' })), null);
  });

  it('explains swaps that remove a source of smoke', () => {
    assert.equal(impactOf('no_waste_burning', driver)?.kind, 'source');
    assert.match(
      (impactOf('no_incense_or_coils', driver) as { effect: string }).effect,
      /fine particles/,
    );
  });

  it('has an emission factor for every commute and a rule for every swap', () => {
    for (const commute of COMMUTES) {
      assert.equal(typeof COMMUTE_FACTORS[commute]?.kg, 'number', commute);
    }
    for (const swap of SWAPS) {
      const impact = impactOf(swap, validProfile({ cooking: 'coal', heating: 'kerosene' }));
      assert.ok(impact, swap);
    }
  });
});
