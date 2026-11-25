import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { finalizePlan } from '../src/plan/finalize.ts';
import { aiPlan, airReport, validProfile } from './helpers.js';

describe('finalizePlan', () => {
  const plan = finalizePlan(aiPlan(), {
    profile: validProfile(),
    report: airReport(),
    author: 'gemini-test',
  });

  it('orders the routine by time of day', () => {
    assert.deepEqual(
      plan.routine.map((step) => step.time),
      ['13:00', '16:00', '19:00', '07:30'],
    );
  });

  it('attaches a computed impact to each swap and drops swaps that would not help', () => {
    assert.deepEqual(
      plan.swaps.map((swap) => [swap.swap, swap.impact.kind]),
      [
        ['commute_metro', 'co2'],
        ['heating_electric', 'smoke'],
      ],
      'cooking_lpg is dropped: the household already cooks on LPG',
    );
  });

  it('drops a swap that repeats an earlier one', () => {
    const repeated = aiPlan();
    repeated.swaps.push({ ...repeated.swaps[0] });
    assert.equal(
      finalizePlan(repeated, { profile: validProfile(), report: airReport(), author: 'rules' })
        .swaps.length,
      2,
    );
  });

  it('adds the live air summary', () => {
    assert.equal(plan.air.aqi, 172);
    assert.equal(plan.air.hours.length, 24);
    assert.equal(plan.headline, aiPlan().headline);
    assert.equal(plan.author, 'gemini-test');
  });
});
