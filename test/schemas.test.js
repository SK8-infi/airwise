import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GROUPS,
  PLAN_JSON_SCHEMA,
  PlanRequestSchema,
  PlanSchema,
  ProfileSchema,
} from '../src/plan/schemas.js';
import { aiPlan, validProfile } from './helpers.js';

/** @returns {string[]} the issue messages for an invalid profile */
const errorsFor = (overrides) =>
  ProfileSchema.safeParse(validProfile(overrides)).error?.issues.map(({ message }) => message) ??
  [];

describe('ProfileSchema', () => {
  it('accepts a complete household and trims text', () => {
    const profile = ProfileSchema.parse(validProfile({ location: '  Lucknow  ' }));
    assert.equal(profile.location, 'Lucknow');
  });

  it('fills defaults for optional fields', () => {
    const { location, people, commute, cooking, heating } = validProfile();
    assert.deepEqual(ProfileSchema.parse({ location, people, commute, cooking, heating }), {
      location,
      audience: 'household',
      people,
      commute,
      cooking,
      heating,
      groups: [],
      commuteKm: 0,
      commuteDays: 0,
      purifier: false,
      notes: '',
      language: 'en',
    });
  });

  it('rejects unknown fields, so clients cannot smuggle extra data into the prompt', () => {
    assert.match(errorsFor({ role: 'system' })[0] ?? '', /Unrecognized key/);
  });

  it('validates group size, commute distance and days', () => {
    assert.deepEqual(errorsFor({ people: 0 }), ['Enter at least one person.']);
    assert.deepEqual(errorsFor({ people: 2.5 }), ['Enter a whole number of people.']);
    assert.deepEqual(errorsFor({ people: 31 }), [
      'A household plan supports up to 30 people. For more, choose a group.',
    ]);
    assert.deepEqual(errorsFor({ audience: 'school', people: 1200 }), []);
    assert.deepEqual(errorsFor({ audience: 'neighbourhood', people: 50_001 }), [
      'Plans support groups of up to 50,000 people.',
    ]);
    assert.equal(errorsFor({ audience: 'stadium' }).length, 1);
    assert.deepEqual(errorsFor({ commuteKm: -1 }), ['The distance cannot be negative.']);
    assert.deepEqual(errorsFor({ commuteKm: 201 }), [
      'Enter a one-way distance of 200 km or less.',
    ]);
    assert.deepEqual(errorsFor({ commuteDays: 8 }), ['Enter 0 to 7 days.']);
    assert.deepEqual(errorsFor({ location: 'x' }), ['Enter your city or town.']);
  });

  it('accepts each care group once', () => {
    assert.deepEqual(errorsFor({ groups: [...GROUPS] }), []);
    assert.deepEqual(errorsFor({ groups: ['children', 'children'] }), ['Choose each group once.']);
    assert.equal(errorsFor({ groups: ['pets'] }).length, 1);
  });

  it('rejects control characters and bidirectional overrides, but keeps line breaks', () => {
    const message = 'Remove unsupported control characters.';
    assert.deepEqual(errorsFor({ notes: 'Night shifts\u0000' }), [message]);
    assert.deepEqual(errorsFor({ location: `Delhi${String.fromCodePoint(0x202e)}x` }), [message]);
    assert.deepEqual(errorsFor({ notes: 'Night shifts\nTight budget\tplease' }), []);
  });

  it('only allows supported commutes, fuels and languages', () => {
    assert.equal(errorsFor({ commute: 'jetpack' }).length, 1);
    assert.equal(errorsFor({ cooking: 'candles' }).length, 1);
    assert.equal(errorsFor({ heating: 'bonfire' }).length, 1);
    assert.equal(errorsFor({ language: 'xx' }).length, 1);
  });
});

describe('PlanSchema', () => {
  it('accepts a plan from Gemini and strips computed fields sent back for refinement', () => {
    const plan = PlanSchema.parse({ ...aiPlan(), air: { aqi: 172 } });
    assert.equal('air' in plan, false);
  });

  it('rejects malformed times, unknown swaps and hidden control characters', () => {
    const bad = (/** @type {object} */ change) =>
      PlanSchema.safeParse({ ...aiPlan(), ...change }).success;
    const step = aiPlan().routine[0];
    assert.equal(bad({ routine: [{ ...step, time: '7:30' }, ...aiPlan().routine] }), false);
    assert.equal(bad({ routine: [{ ...step, time: '24:00' }, ...aiPlan().routine] }), false);
    const swap = aiPlan().swaps[0];
    assert.equal(bad({ swaps: [{ ...swap, swap: 'buy_a_tesla' }, swap] }), false);
    assert.equal(bad({ headline: `Clean${String.fromCodePoint(0x202e)}air` }), false);
    assert.equal(bad({ indoor: [] }), false);
  });
});

describe('PlanRequestSchema', () => {
  it('accepts a refinement with feedback', () => {
    const request = {
      profile: validProfile(),
      refine: { plan: aiPlan(), feedback: 'No purifier' },
    };
    assert.equal(PlanRequestSchema.safeParse(request).success, true);
  });

  it('requires meaningful feedback when refining', () => {
    const request = { profile: validProfile(), refine: { plan: aiPlan(), feedback: ' ok ' } };
    const [issue] = PlanRequestSchema.safeParse(request).error?.issues ?? [];
    assert.deepEqual(issue?.path, ['refine', 'feedback']);
  });
});

describe('PLAN_JSON_SCHEMA', () => {
  const json = JSON.stringify(PLAN_JSON_SCHEMA);

  it('requires every plan section and guides the model', () => {
    assert.deepEqual(PLAN_JSON_SCHEMA.required, [
      'headline',
      'summary',
      'routine',
      'indoor',
      'swaps',
      'protect',
    ]);
    assert.match(json, /24-hour HH:MM/);
  });

  it('omits numeric bounds, patterns and the $schema keyword that Gemini does not need', () => {
    assert.doesNotMatch(json, /"minimum"|"maximum"|"pattern"|\$schema/);
  });
});
