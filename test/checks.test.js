import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeAir } from '../src/air/exposure.js';
import { planIssues } from '../src/plan/checks.js';
import { aiPlan, airReport } from './helpers.js';

// AQI 172 now; the cleanest window is 13:00-16:00 and the fixture plan has a 13:00 step.
const air = describeAir(airReport());

describe('planIssues', () => {
  it('accepts a plan that is consistent with the air data', () => {
    assert.deepEqual(planIssues(aiPlan(), air), []);
  });

  it('asks for a routine step in the cleanest window when there is none', () => {
    const plan = aiPlan();
    plan.routine = plan.routine.filter((step) => step.time !== '13:00');
    assert.deepEqual(planIssues(plan, air), [
      'Add a routine step at 13:00, when the cleanest window (13:00-16:00) starts.',
    ]);
    assert.deepEqual(planIssues(plan, { ...air, windows: null }), [], 'no forecast, no window');
  });

  it('rejects claims that unhealthy air is safe, but allows them when the air is good', () => {
    const plan = aiPlan();
    plan.summary = 'Good news: the air is safe today, so no mask is needed.';
    assert.match(planIssues(plan, air)[0] ?? '', /^Do not say the air is safe.*AQI is 172/);
    assert.deepEqual(planIssues(plan, { ...air, aqi: 42 }), []);
    for (const claim of ['There is no need for a mask.', 'Safe to play outside now.']) {
      assert.equal(planIssues({ ...aiPlan(), summary: claim }, air).length, 1, claim);
    }
    const caution = 'Wear an N95 mask; no mask is perfect, so keep trips short.';
    assert.deepEqual(planIssues({ ...aiPlan(), summary: caution }, air), []);
  });

  it('rejects AQI figures that are not in the data', () => {
    const plan = aiPlan();
    plan.headline = 'AQI 172 now, falling to AQI of 999 later';
    plan.protect[0] = { group: 'children', advice: 'At AQI 999, keep children indoors.' };
    assert.deepEqual(planIssues(plan, air), [
      'The AQI 999 is not in the data (now 172); remove it.',
    ]);
    const forecast = air.hours.at(-1)?.aqi;
    plan.headline = `AQI around ${forecast} tonight`;
    plan.protect[0] = { group: 'children', advice: 'Keep play short.' };
    assert.deepEqual(planIssues(plan, air), [], 'forecast figures are allowed');
  });
});
