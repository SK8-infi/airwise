/** Client for the planning API, with a shape check on every response. */

import type { FinalPlan } from '../src/plan/finalize.ts';
import type { Profile } from '../src/plan/schemas.ts';
import { isPlan } from './shape.ts';

const SERVER_ERROR = 'Something went wrong. Please try again.';

/** A plan, or a user-facing error with per-field messages. */
export type PlanResult =
  | { plan: FinalPlan }
  | { plan?: undefined; error: string; fields?: Record<string, string> };

/**
 * Requests a new or refined plan. Rejects only when the server cannot be reached.
 * @returns the plan, or a user-facing error with per-field messages
 */
export async function requestPlan(body: {
  profile: Profile;
  refine?: object;
}): Promise<PlanResult> {
  const response = await fetch('/api/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload: { plan?: FinalPlan; error?: string; fields?: Record<string, string> } =
    await response.json().catch(() => ({}));
  if (response.ok && isPlan(payload.plan)) return { plan: payload.plan };
  return { error: payload.error ?? SERVER_ERROR, fields: payload.fields };
}
