/** Keeps the current plan in the browser so it survives a reload. Nothing is stored on a server. */

import { isSavedPlan } from './shape.ts';
import type { SavedPlan } from './state.ts';

const STORAGE_ITEM = 'airwise.plan.v1';

/**
 * Reads the saved plan, discarding anything that is not a plan this version can show.
 */
export function readSaved(): SavedPlan | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_ITEM) ?? 'null');
    if (isSavedPlan(value)) return value;
    if (value !== null) localStorage.removeItem(STORAGE_ITEM);
    return null;
  } catch {
    return null;
  }
}

/** Saves the plan, or forgets it when there is none. */
export function writeSaved(value: SavedPlan | null): void {
  try {
    if (value) localStorage.setItem(STORAGE_ITEM, JSON.stringify(value));
    else localStorage.removeItem(STORAGE_ITEM);
  } catch {
    // Storage may be unavailable (private browsing, quota); the plan still works this visit.
  }
}
