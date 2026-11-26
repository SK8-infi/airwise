/** The household form in a real page: accessibility, help text, options and inline validation. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COMMUTES, COOKING_FUELS, GROUPS, HEATING, LANGUAGES } from '../src/plan/schemas.ts';
import { axeViolations, load } from './support/page.ts';

describe('household form', () => {
  it('has no WCAG 2.2 AAA, AA or best-practice violations', async () => {
    const { window } = load();
    assert.deepEqual(await axeViolations(window), []);
  });

  it('gives every field help, explains abbreviations and names links by purpose', () => {
    const { window } = load();
    const doc = window.document;
    const fields = doc.querySelectorAll(
      '#plan-form :is(input:not([type="radio"], [type="checkbox"]), select, textarea), #feedback',
    );
    for (const field of fields) {
      const ids = field.getAttribute('aria-describedby')?.split(' ') ?? [];
      assert.ok(
        ids.some((id) => doc.getElementById(id)?.classList.contains('hint')),
        field.id,
      );
    }
    for (const abbr of doc.querySelectorAll('abbr')) assert.ok(abbr.title, abbr.textContent);
    assert.deepEqual(
      [...doc.querySelectorAll('.glossary dt')].map(({ textContent }) => textContent),
      ['AI', 'AQI', 'PM2.5', 'µg/m³', 'N95 or FFP2 mask', 'CO₂', 'PDF'],
    );
    const links = [...doc.querySelectorAll('nav a')].map(({ textContent }) => textContent);
    assert.ok(
      links.every((text) => text.endsWith(' section')),
      links.join(),
    );
  });

  it('offers exactly the options the API accepts', () => {
    const { window } = load();
    const values = (selector: string) =>
      [...window.document.querySelectorAll<HTMLInputElement>(selector)].map(({ value }) => value);
    assert.deepEqual(values('#commute option'), COMMUTES);
    assert.deepEqual(values('#cooking option'), COOKING_FUELS);
    assert.deepEqual(values('#heating option'), HEATING);
    assert.deepEqual(values('#language option'), Object.keys(LANGUAGES));
    assert.deepEqual(values('input[name="groups"]'), GROUPS);
  });

  it('flags each invalid field inline, focuses the first and clears errors on input', () => {
    const { $, window, fetch } = load();
    $('#plan-form').requestSubmit();
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(window.document.activeElement, $('#location'));
    assert.equal($('#location').getAttribute('aria-invalid'), 'true');
    assert.notEqual($('#location-error').textContent, '');
    assert.notEqual($('#people-error').textContent, '');

    $('#location').value = 'Pune';
    $('#location').dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal($('#location-error').textContent, '');
    assert.equal($('#location').hasAttribute('aria-invalid'), false);
  });

  it('falls back to a generic message when the browser provides none', () => {
    const { $, window } = load();
    Object.defineProperty(window.HTMLInputElement.prototype, 'validationMessage', {
      get: () => '',
    });
    $('#plan-form').requestSubmit();
    assert.equal($('#location-error').textContent, 'Please check this field.');
  });
});
