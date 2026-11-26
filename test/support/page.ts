/**
 * Loads the real index.html in jsdom for UI tests: a fresh page per test with the app started,
 * stubbed fetch, a form filler and an axe-core audit. Browser globals are restored after each
 * test.
 */

import { readFile } from 'node:fs/promises';
import { afterEach, mock } from 'node:test';
import axe from 'axe-core';
import { type DOMWindow, JSDOM, VirtualConsole } from 'jsdom';
import { finalizePlan } from '../../src/plan/finalize.ts';
import type { Profile } from '../../src/plan/schemas.ts';
import { initApp } from '../../web/app.ts';
import type { SavedPlan } from '../../web/state.ts';
import { aiPlan, airReport, validProfile } from '../helpers.ts';

const HTML = await readFile(new URL('../../public/index.html', import.meta.url), 'utf8');
/** Where the app keeps the plan in browser storage. */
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
export const reply = (status: number, body?: unknown) => ({
  ok: status < 400,
  status,
  json: async () => body,
});

/** A stand-in for fetch that answers with a minimal Response. */
export type FetchStub = (url: string, init?: RequestInit) => Promise<ReturnType<typeof reply>>;

/** The element types UI tests read: form controls, forms and links. */
export type PageElement = HTMLInputElement & HTMLFormElement & HTMLAnchorElement;

/** Finds an element that the test knows is in the page. */
export type Query = <T extends Element = PageElement>(selector: string) => T;

/** A plan as the API returns it, plus the browser-side state around it. */
export const savedPlan = (progress: Partial<SavedPlan> = {}): SavedPlan => {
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
export const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * Loads index.html in jsdom, exposes its globals to the app module and starts the app.
 * @param options.saved a plan already in storage, or raw text to test corrupt storage
 */
export function load({
  fetch = async () => reply(200, { plan: savedPlan().plan }),
  saved,
}: {
  fetch?: FetchStub;
  saved?: object | string;
} = {}) {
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
  const $: Query = (selector) => window.document.querySelector(selector) as never;
  return { window, $, fetch: fetchStub };
}

/** Fills the household form. */
export function fillForm($: Query, profile: Profile) {
  for (const box of $('#plan-form').querySelectorAll<HTMLInputElement>('input[name="groups"]')) {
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
  ] as const) {
    $(`#${name}`).value = String(profile[name]);
  }
}

/** Axe violations in the page, as "rule: selectors" strings. */
export async function axeViolations(window: DOMWindow): Promise<string[]> {
  window.eval(axe.source);
  const audit = (window as unknown as { axe: typeof axe }).axe;
  const { violations } = await audit.run(window.document, {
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
    if (originalGlobals.has(prop)) Reflect.set(globalThis, prop, originalGlobals.get(prop));
    else Reflect.deleteProperty(globalThis, prop);
  }
});
