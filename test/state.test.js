import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adoptedImpact,
  EMPTY,
  replacePlan,
  setProgress,
  stepKey,
  undo,
} from '../public/js/state.js';
import { finalizePlan } from '../src/plan/finalize.js';
import { aiPlan, airReport, validProfile } from './helpers.js';

const profile = validProfile();
const plan = finalizePlan(aiPlan(), { profile, report: airReport(), author: 'gemini-test' });
const firstStep = stepKey(plan.routine[0] ?? { time: '', activity: '' });
const saved = {
  profile,
  plan,
  done: [firstStep],
  applied: ['Seal window gaps'],
  adopted: ['commute_metro', 'heating_electric'],
};
const NEW_PLAN = { keepProgress: false };
const REFINEMENT = { keepProgress: true };

describe('replacePlan', () => {
  it('shows a new plan with no progress and remembers the old one for undo', () => {
    const state = replacePlan({ current: saved, previous: null }, { profile, plan }, NEW_PLAN);
    assert.deepEqual(state.current, { profile, plan, done: [], applied: [], adopted: [] });
    assert.equal(state.previous, saved);
  });

  it('keeps progress on refinement only for items still in the plan', () => {
    const refined = {
      ...plan,
      indoor: plan.indoor.filter((fix) => fix.title !== 'Seal window gaps'),
      swaps: plan.swaps.filter((swap) => swap.swap !== 'heating_electric'),
    };
    const state = replacePlan(
      { current: saved, previous: null },
      { profile, plan: refined },
      REFINEMENT,
    );
    assert.deepEqual(state.current?.done, [firstStep]);
    assert.deepEqual(state.current?.applied, []);
    assert.deepEqual(state.current?.adopted, ['commute_metro']);
  });

  it('starts from empty progress when there is no plan yet', () => {
    const state = replacePlan(EMPTY, { profile, plan }, REFINEMENT);
    assert.deepEqual(
      [state.current?.done, state.current?.applied, state.current?.adopted, state.previous],
      [[], [], [], null],
    );
  });
});

describe('undo', () => {
  it('restores the replaced plan, one step deep', () => {
    const replaced = replacePlan({ current: saved, previous: null }, { profile, plan }, NEW_PLAN);
    assert.deepEqual(undo(replaced), { current: saved, previous: null });
  });
});

describe('setProgress', () => {
  it('adds and removes marks without changing the original', () => {
    const more = setProgress(saved, { list: 'applied', value: 'Wet-mop floors', checked: true });
    assert.deepEqual(more.applied, ['Seal window gaps', 'Wet-mop floors']);
    assert.deepEqual(
      setProgress(more, { list: 'applied', value: 'Seal window gaps', checked: false }).applied,
      ['Wet-mop floors'],
    );
    assert.deepEqual(saved.applied, ['Seal window gaps'], 'the input is not mutated');
  });
});

describe('adoptedImpact', () => {
  it('adds up the CO2 saved by adopted swaps, counting smoke-only swaps without CO2', () => {
    assert.deepEqual(adoptedImpact(saved), { kgPerWeek: 15.6, kgPerYear: 811, count: 2 });
    assert.deepEqual(adoptedImpact({ ...saved, adopted: [] }), {
      kgPerWeek: 0,
      kgPerYear: 0,
      count: 0,
    });
  });
});
