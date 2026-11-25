/**
 * Loads the real index.html in jsdom for UI tests: a fresh page per test with the app started,
 * stubbed fetch, a form filler and an axe-core audit. Browser globals are restored after each
 * test.
 */

import { readFile } from 'node:fs/promises';
import { afterEach, mock } from 'node:test';
import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';
import { initApp } from '../../public/js/app.js';
import { finalizePlan } from '../../src/plan/finalize.js';
import { aiPlan, airReport, validProfile } from '../helpers.js';

const HTML = await readFile(new URL('../../public/index.html', import.meta.url), 'utf8');
export const STORAGE_ITEM = 'airwise.plan.v1';
const AXE_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag2aaa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
  'best-practice',
];

/** A minimal fetch Response. */
export const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

/** A plan as the API returns it, plus the browser-side state around it. */
export const savedPlan = (progress = {}) => {
  const profile = validProfile();
  return {
    profile,
    plan: finalizePlan(aiPlan(), { profile, report: airReport(), author: 'gemini-test' }),
    done: [],
    applied: [],
    adopted: [],
    ...progress,
  };
};

/** Lets the stubbed fetch and the promise chain behind it finish. */
export const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Loads index.html in jsdom, exposes its globals to the app module and starts the app.
 * @param {{ fetch?: Function, saved?: object | string }} [options]
 */
export function load({ fetch = async () => reply(200, { plan: savedPlan().plan }), saved } = {}) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.forwardTo(console, { jsdomErrors: ['unhandled-exception'] });
  const { window } = new JSDOM(HTML, {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    virtualConsole,
  });
  if (saved) {
    window.localStorage.setItem(
      STORAGE_ITEM,
      typeof saved === 'string' ? saved : JSON.stringify(saved),
    );
  }
  window.HTMLElement.prototype.scrollIntoView = mock.fn(); // Not implemented by jsdom.
  const fetchStub = mock.fn(fetch);
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    FormData: window.FormData,
    fetch: fetchStub,
  });
  initApp();
  return { window, $: (selector) => window.document.querySelector(selector), fetch: fetchStub };
}

/** Fills the household form. */
export function fillForm($, profile) {
  for (const box of $('#plan-form').querySelectorAll('input[name="groups"]')) {
    box.checked = profile.groups.includes(box.value);
  }
  $(`input[name="purifier"][value="${profile.purifier ? 'yes' : 'no'}"]`).checked = true;
  for (const name of [
    'location',
    'audience',
    'people',
    'commute',
    'commuteKm',
    'commuteDays',
    'cooking',
    'heating',
    'notes',
    'language',
  ]) {
    $(`#${name}`).value = String(profile[name]);
  }
}

/** @returns {Promise<string[]>} axe violations as "rule: selectors" strings */
export async function axeViolations(window) {
  window.eval(axe.source);
  const { violations } = await window.axe.run(window.document, {
    runOnly: { type: 'tag', values: AXE_TAGS },
  });
  // Spread into a Node array: arrays from the jsdom realm fail strict deep-equality checks.
  return [...violations].map(
    ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(', ')}`,
  );
}

const TRACKED_GLOBALS = ['window', 'document', 'localStorage', 'FormData', 'fetch'];
const originalGlobals = new Map();
for (const prop of TRACKED_GLOBALS) {
  if (Reflect.has(globalThis, prop)) originalGlobals.set(prop, Reflect.get(globalThis, prop));
}

afterEach(() => {
  mock.restoreAll();
  for (const prop of TRACKED_GLOBALS) {
    if (originalGlobals.has(prop)) globalThis[prop] = originalGlobals.get(prop);
    else delete globalThis[prop];
  }
});
