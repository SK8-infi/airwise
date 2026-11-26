import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, describe, it, mock } from 'node:test';
import { JSDOM } from 'jsdom';

const HTML = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

describe('client entrypoint (main.js)', () => {
  const originalGlobals = new Map();
  const trackedGlobals = ['window', 'document', 'localStorage', 'FormData', 'fetch'];
  for (const prop of trackedGlobals) {
    if (Reflect.has(globalThis, prop)) {
      originalGlobals.set(prop, Reflect.get(globalThis, prop));
    }
  }

  afterEach(() => {
    mock.restoreAll();
    for (const prop of trackedGlobals) {
      if (originalGlobals.has(prop)) {
        Reflect.set(globalThis, prop, originalGlobals.get(prop));
      } else {
        Reflect.deleteProperty(globalThis, prop);
      }
    }
  });

  it('initialises the application on import', async () => {
    const { window } = new JSDOM(HTML, { url: 'http://localhost/' });
    Object.assign(globalThis, {
      window,
      document: window.document,
      localStorage: window.localStorage,
      FormData: window.FormData,
      fetch: mock.fn(),
    });

    await import('../web/main.ts');

    const form = window.document.getElementById('plan-form') as HTMLFormElement;
    form.requestSubmit();
    assert.equal(
      window.document.getElementById('location')?.getAttribute('aria-invalid'),
      'true',
      'initApp() wired up inline validation',
    );
  });
});
