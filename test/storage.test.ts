import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { readSaved, writeSaved } from '../web/storage.ts';
import { savedPlan } from './support/page.ts';

const KEY = 'airwise.plan.v1';

/** A minimal localStorage double; `broken` makes every call throw, as private browsing can. */
function useStorage({
  broken = false,
  initial = {},
}: {
  broken?: boolean;
  initial?: Record<string, string>;
} = {}) {
  const items = new Map<string, string>(Object.entries(initial));
  const fail = () => {
    throw new Error('SecurityError');
  };
  const storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
    getItem: broken ? fail : (key) => items.get(key) ?? null,
    setItem: broken ? fail : (key, value) => void items.set(key, value),
    removeItem: broken ? fail : (key) => void items.delete(key),
  };
  Reflect.set(globalThis, 'localStorage', storage);
  return items;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('saved plan storage', () => {
  it('round-trips a plan and clears it', () => {
    const items = useStorage();
    const saved = savedPlan();
    writeSaved(saved);
    assert.deepEqual(readSaved(), saved);
    writeSaved(null);
    assert.equal(items.has(KEY), false);
    assert.equal(readSaved(), null);
  });

  it('discards data it cannot show, and survives unreadable JSON', () => {
    const items = useStorage({ initial: { [KEY]: JSON.stringify({ plan: {} }) } });
    assert.equal(readSaved(), null);
    assert.equal(items.has(KEY), false, 'an unusable plan is forgotten');
    useStorage({ initial: { [KEY]: '{not json' } });
    assert.equal(readSaved(), null);
  });

  it('keeps the page working when storage is unavailable', () => {
    useStorage({ broken: true });
    assert.equal(readSaved(), null);
    assert.doesNotThrow(() => writeSaved(savedPlan()));
    assert.doesNotThrow(() => writeSaved(null));
  });
});
