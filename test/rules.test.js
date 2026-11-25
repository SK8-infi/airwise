import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { rulesPlan } from '../src/plan/rules.ts';
import { PlanSchema, SWAPS } from '../src/plan/schemas.ts';
import { airReport, validProfile } from './helpers.js';

describe('rulesPlan', () => {
  it('writes a complete, valid plan from the live air data alone', () => {
    const plan = rulesPlan(validProfile(), airReport());
    assert.deepEqual(PlanSchema.parse(plan), plan);
    assert.match(plan.summary, /built-in rules/);
    assert.ok(
      plan.routine.some((step) => step.time === '13:00'),
      'uses the cleanest window',
    );
    assert.ok(
      plan.routine.some((step) => step.time === '19:00'),
      'warns about the dirtiest',
    );
    assert.deepEqual(
      plan.protect.map((item) => item.group),
      ['children', 'elderly'],
    );
  });

  it('only suggests swaps that help, and fixes that suit the home', () => {
    const plan = rulesPlan(validProfile({ cooking: 'biomass', purifier: true }), airReport());
    for (const swap of plan.swaps) assert.ok(SWAPS.includes(swap.swap));
    assert.ok(plan.swaps.length <= 5);
    const titles = plan.indoor.map((fix) => fix.title);
    assert.ok(titles.includes('Ventilate while cooking'));
    assert.ok(titles.includes('Use your purifier well'));
    assert.match(plan.routine.at(-1)?.activity ?? '', /purifier/);
  });

  it('copes without a forecast and protects everyone when no group is listed', () => {
    const report = airReport({ hourly: airReport().hourly.slice(0, 2) });
    const plan = rulesPlan(validProfile({ groups: [], commute: 'none' }), report);
    assert.deepEqual(PlanSchema.parse(plan), plan);
    assert.ok(plan.routine.some((step) => /short/.test(step.activity)));
    assert.deepEqual(
      plan.protect.map((item) => item.group),
      ['everyone'],
    );
    assert.ok(plan.indoor.some((fix) => fix.title === 'Build a box-fan filter'));
  });
});
