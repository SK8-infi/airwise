/** Requesting a plan from the page: rendering, saving and every way a request can fail. */

import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { validProfile } from './helpers.ts';
import {
  axeViolations,
  type FetchStub,
  fillForm,
  load,
  reply,
  STORAGE_ITEM,
  savedPlan,
  settle,
} from './support/page.ts';

describe('plan request', () => {
  it('sends the household, renders an accessible plan and saves it', async () => {
    const { $, window, fetch } = load();
    fillForm($, validProfile({ purifier: true, language: 'hi' }));
    $('#plan-form').requestSubmit();
    assert.equal($('#plan-form').getAttribute('aria-busy'), 'true');
    assert.match($('#plan-form [role="status"]').textContent, /Checking your air/);
    await settle();

    const [url, init] = fetch.mock.calls[0].arguments;
    assert.equal(url, '/api/plan');
    assert.deepEqual(JSON.parse(String(init?.body)), {
      profile: validProfile({ purifier: true, language: 'hi' }),
    });
    assert.equal($('#results').hidden, false);
    assert.equal(window.document.activeElement, $('#plan-title'));
    assert.equal(window.document.title, 'A safer smog day for your family · AirWise');
    assert.equal($('#plan-title span').getAttribute('lang'), 'hi');
    assert.equal(
      $('#plan-place').textContent,
      'New Delhi, National Capital Territory of Delhi, India',
    );

    assert.equal($('#air-aqi').textContent, '172');
    assert.equal($('#air-category').textContent, 'Unhealthy');
    assert.equal($('#air-now').dataset.band, 'unhealthy');
    assert.match($('#air-pm').textContent, /61\.5 µg\/m³, 4\.1 times the WHO daily guideline/);
    assert.match($('#air-mask').textContent, /N95 or FFP2/);
    assert.match($('#air-time').textContent, /^Reading for 08:00 local time on /);
    assert.match($('#forecast-windows').textContent, /Cleanest hours: 13:00–16:00/);
    assert.match($('#forecast-windows').textContent, /about 61% less/);
    assert.equal($('#forecast-bars').children.length, 24);
    assert.equal($('#forecast-rows').children.length, 24);

    assert.deepEqual(
      [...window.document.querySelectorAll('#routine-list time')].map(
        ({ textContent }) => textContent,
      ),
      ['13:00', '16:00', '19:00', '07:30'],
    );
    assert.equal($('#fix-list').children.length, 3);
    assert.match($('#fix-list li').textContent, /Seal window gaps.*Free.*Easy/s);
    assert.match(
      $('#swap-list li').textContent,
      /Saves about 15\.6 kg of CO₂ a week \(811 kg a year\)/,
    );
    assert.match($('#swap-list > li:nth-child(2)').textContent, /Indoor smoke: high → none/);
    assert.match($('#swap-list .working').textContent, /How this was worked out.*15\.6 kg.*DEFRA/s);
    assert.match($('#plan-author').textContent, /Written by Google Gemini \(gemini-test\)/);
    const reminder = $('#routine-list .reminder');
    assert.match(
      reminder.textContent,
      /^Add to Google Calendar: Open windows for 20 minutes \(opens in a new tab\)$/,
    );
    assert.match(reminder.href, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=/);
    assert.match($('#forecast-windows').textContent, /roughly 60 µg less PM2\.5 for every hour/);
    assert.equal($('#protect-list strong').textContent, 'Children');
    assert.equal($('#routine-progress').textContent, '0 of 4 steps done');
    assert.equal($('#fix-progress').textContent, '0 of 3 fixes in place');
    assert.match($('#swap-tally').textContent, /Tick the swaps/);
    assert.equal(JSON.parse(String(localStorage.getItem(STORAGE_ITEM))).profile.language, 'hi');
    assert.deepEqual(await axeViolations(window), []);
  });

  it('counts empty commute fields as zero', async () => {
    const { $, fetch } = load();
    fillForm($, validProfile({ commute: 'none' }));
    $('#commuteKm').value = '';
    $('#commuteDays').value = '';
    $('#plan-form').requestSubmit();
    await settle();
    const { profile } = JSON.parse(String(fetch.mock.calls[0].arguments[1]?.body));
    assert.deepEqual([profile.commuteKm, profile.commuteDays, profile.purifier], [0, 0, false]);
  });

  it('shows server validation messages next to the matching fields', async () => {
    const fields = { location: 'We could not find that place. Try a nearby city.', groups: 'Bad' };
    const { $, window } = load({
      fetch: async () => reply(422, { error: 'We could not find that place.', fields }),
    });
    fillForm($, validProfile());
    $('#plan-form').requestSubmit();
    await settle();
    assert.equal($('#location-error').textContent, fields.location);
    assert.equal(window.document.activeElement, $('#location'));
    assert.equal(
      $('#plan-form [role="alert"]').textContent,
      'We could not find that place. Bad',
      'messages for fields without a slot are reported in the alert',
    );
  });

  it('explains failures without a JSON body or a valid plan, and network errors', async () => {
    const failures: [FetchStub, string][] = [
      [
        async () => ({ ok: false, status: 502, json: async () => JSON.parse('<html>') }),
        'Something went wrong. Please try again.',
      ],
      [async () => reply(200, {}), 'Something went wrong. Please try again.'],
      [
        async () => reply(200, { plan: { headline: 'Half' } }),
        'Something went wrong. Please try again.',
      ],
      [
        async () => Promise.reject(new TypeError('Failed to fetch')),
        'Could not reach the planner. Check your connection and try again.',
      ],
    ];
    for (const [fetch, message] of failures) {
      const { $ } = load({ fetch });
      fillForm($, validProfile());
      $('#plan-form').requestSubmit();
      await settle();
      assert.equal($('#plan-form [role="alert"]').textContent, message);
      assert.equal($('#results').hidden, true);
    }
  });

  it('ignores repeat submissions while a plan is being made', async () => {
    let release = () => {};
    const { $, fetch } = load({
      fetch: () =>
        new Promise((resolve) => {
          release = () => resolve(reply(200, { plan: savedPlan().plan }));
        }),
    });
    fillForm($, validProfile());
    $('#plan-form').requestSubmit();
    $('#plan-form').requestSubmit();
    assert.equal(fetch.mock.callCount(), 1);
    release();
    await settle();
    assert.equal($('#plan-form').getAttribute('aria-busy'), 'false');
  });

  it('keeps working when browser storage is unavailable', async () => {
    const { $, window } = load();
    mock.method(window.Storage.prototype, 'setItem', () => {
      throw new Error('QuotaExceededError');
    });
    fillForm($, validProfile());
    $('#plan-form').requestSubmit();
    await settle();
    assert.equal($('#results').hidden, false);
  });
});
