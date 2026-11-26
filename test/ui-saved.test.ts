/** A saved plan: restoring it, tracking progress, refining, undo, printing and starting over. */

import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { validProfile } from './helpers.ts';
import { fillForm, load, reply, STORAGE_ITEM, savedPlan, settle } from './support/page.ts';

describe('saved plan', () => {
  it('is restored with progress and the household, without moving focus', () => {
    const saved = savedPlan({
      done: ['07:30 Masks on for the school walk'],
      adopted: ['commute_metro'],
    });
    saved.profile = validProfile({ purifier: true, commute: 'none', commuteKm: 0, commuteDays: 0 });
    const { $, window } = load({ saved });
    assert.equal($('#results').hidden, false);
    assert.equal($('#location').value, 'New Delhi');
    assert.equal($('input[name="groups"][value="children"]').checked, true);
    assert.equal($('input[name="groups"][value="heart"]').checked, false);
    assert.equal($('input[name="purifier"][value="yes"]').checked, true);
    assert.equal($('#commuteKm').value, '', 'a zero distance shows as empty');
    assert.equal($('#routine-3').checked, true, 'the 07:30 step is tomorrow, so it comes last');
    assert.match($('#routine-list li:last-child').textContent, /07:30Tomorrow/);
    assert.equal($('#routine-progress').textContent, '1 of 4 steps done');
    assert.notEqual(window.document.activeElement, $('#plan-title'));
  });

  it('discards invalid saved data and forgets plans it cannot show', () => {
    assert.equal(load({ saved: '{not json' }).$('#results').hidden, true);
    for (const broken of [
      { profile: {}, plan: {} },
      { ...savedPlan(), adopted: 'commute_metro' },
    ]) {
      const { $ } = load({ saved: broken });
      assert.equal($('#results').hidden, true);
      assert.equal(localStorage.getItem(STORAGE_ITEM), null, 'invalid data is discarded');
    }
    // A plan of the right shape that still cannot be shown is forgotten too.
    const unshowable = savedPlan();
    unshowable.plan.air.time = 'not a time';
    const { $ } = load({ saved: unshowable });
    assert.equal($('#results').hidden, true);
    assert.equal(localStorage.getItem(STORAGE_ITEM), null);
  });

  it('tracks steps, fixes and swaps as they are ticked, with the combined impact', () => {
    const { $, window } = load({ saved: savedPlan() });
    const stored = () => JSON.parse(String(localStorage.getItem(STORAGE_ITEM)));
    $('#routine-1').click();
    $('#fix-0').click();
    assert.equal($('#routine-progress').textContent, '1 of 4 steps done');
    assert.equal($('#fix-progress').textContent, '1 of 3 fixes in place');
    assert.deepEqual(stored().applied, ['Seal window gaps']);

    $('#swap-1').click();
    assert.equal(
      $('#swap-tally').textContent,
      '1 of 2 swaps chosen, cutting smoke at home or nearby.',
    );
    $('#swap-0').click();
    assert.equal(
      $('#swap-tally').textContent,
      '2 of 2 swaps chosen, saving about 15.6 kg of CO₂ a week (811 kg a year).',
    );
    $('#fix-0').click();
    assert.deepEqual(stored().applied, []);
    $('#feedback').dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.deepEqual(
      stored().adopted,
      ['heating_electric', 'commute_metro'],
      'other changes are ignored',
    );
  });

  it('describes clean air without a guideline multiple or forecast windows', () => {
    const saved = savedPlan();
    Object.assign(saved.plan.air, { whoMultiple: 0.6, windows: null });
    const { $ } = load({ saved });
    assert.match($('#air-pm').textContent, /within the WHO daily guideline/);
    assert.match($('#forecast-windows').textContent, /No hourly forecast/);
  });

  it('refines the plan with the user’s feedback, keeping progress that still applies', async () => {
    const saved = savedPlan({ applied: ['Seal window gaps'] });
    const refined = { ...saved.plan, headline: 'A cheaper clean-air day' };
    const { $, fetch } = load({ saved, fetch: async () => reply(200, { plan: refined }) });
    $('#feedback').value = 'We cannot afford a purifier';
    $('#refine-form').requestSubmit();
    await settle();

    const body = JSON.parse(String(fetch.mock.calls[0].arguments[1]?.body));
    assert.deepEqual(body, {
      profile: saved.profile,
      refine: { plan: saved.plan, feedback: 'We cannot afford a purifier' },
    });
    assert.equal($('#plan-title').textContent, 'A cheaper clean-air day');
    assert.equal($('#feedback').value, '', 'the feedback box is cleared');
    assert.equal($('#fix-0').checked, true);
    assert.equal($('#refine-form [role="status"]').textContent, 'Your plan is ready.');
  });

  it('explains problems with household details that the refine form does not show', async () => {
    const { $ } = load({
      saved: savedPlan(),
      fetch: async () =>
        reply(400, {
          error: 'Some details need attention.',
          fields: { location: 'Enter your city.' },
        }),
    });
    $('#feedback').value = 'Make it simpler';
    $('#refine-form').requestSubmit();
    await settle();
    assert.equal(
      $('#refine-form [role="alert"]').textContent,
      'Some details need attention. Enter your city.',
    );
  });

  it('lets the user undo a plan that replaced the previous one', async () => {
    const saved = savedPlan();
    const replacement = { ...saved.plan, headline: 'Brand new plan' };
    const { $, window } = load({ saved, fetch: async () => reply(200, { plan: replacement }) });
    const undo = $('[data-action="undo"]');
    undo.click(); // Nothing to undo yet.
    assert.equal($('#plan-title').textContent, 'A safer smog day for your family');

    fillForm($, validProfile({ location: 'Lucknow' }));
    $('#plan-form').requestSubmit();
    await settle();
    assert.equal($('#plan-title').textContent, 'Brand new plan');
    assert.equal(undo.hidden, false);

    undo.click();
    assert.equal($('#plan-title').textContent, 'A safer smog day for your family');
    assert.equal($('#location').value, 'New Delhi', 'the form matches the restored plan');
    assert.equal(undo.hidden, true);
    assert.equal(window.document.activeElement, $('#plan-title'));
  });

  it('requires feedback before refining', () => {
    const { $, fetch } = load({ saved: savedPlan() });
    $('#refine-form').requestSubmit();
    assert.equal(fetch.mock.callCount(), 0);
    assert.notEqual($('#feedback-error').textContent, '');
  });

  it('prints, and starts over after confirmation', () => {
    const { $, window } = load({ saved: savedPlan() });
    const print = mock.fn();
    window.print = print;
    $('[data-action="print"]').click();
    assert.equal(print.mock.callCount(), 1);

    $('#plan-summary').click(); // Clicks outside the action buttons do nothing.
    window.confirm = () => false;
    $('[data-action="reset"]').click();
    assert.equal($('#results').hidden, false, 'cancelling keeps the plan');

    window.confirm = () => true;
    $('[data-action="reset"]').click();
    assert.equal($('#results').hidden, true);
    assert.equal(localStorage.getItem(STORAGE_ITEM), null);
    assert.equal(window.document.activeElement, $('#plan-form input'));
    assert.equal(window.document.title, 'AirWise · Clean-air plans for smog season');

    $('[data-action="print"]').click(); // Hidden actions do nothing once the plan is gone.
    assert.equal(print.mock.callCount(), 1);
  });
});
