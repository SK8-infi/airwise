import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeImpact } from '../web/render-items.ts';

const co2 = { kind: 'co2' as const, formula: '', sources: [] };

describe('describeImpact', () => {
  it('puts each kind of computed impact into plain words', () => {
    assert.equal(
      describeImpact({ ...co2, kgPerWeek: 15.6, kgPerYear: 811, people: 1 }),
      'Saves about 15.6 kg of CO₂ a week (811 kg a year).',
    );
    assert.equal(
      describeImpact({ kind: 'smoke', from: 'high', to: 'none', sources: [] }),
      'Indoor smoke: high → none.',
    );
    assert.equal(
      describeImpact({ kind: 'source', effect: 'Removes a source of smoke.' }),
      'Removes a source of smoke.',
    );
  });

  it('states the combined impact when a whole community group switches', () => {
    assert.equal(
      describeImpact({ ...co2, kgPerWeek: 312, kgPerYear: 16224, people: 20 }),
      'Saves about 312 kg of CO₂ a week (16,224 kg a year) if all 20 people switch.',
    );
  });
});
