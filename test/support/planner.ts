/** Builds a planner around test doubles, and matches the errors it throws. */

import type { AirClient } from '../../src/air/client.ts';
import type { GenAi } from '../../src/plan/gemini.ts';
import { createPlanner } from '../../src/plan/planner.ts';
import type { PlanRequest } from '../../src/plan/schemas.ts';
import { fakeAir, validProfile } from '../helpers.ts';

/** A plan request for a valid profile, with optional overrides. */
export const request = (overrides: Record<string, unknown> = {}): PlanRequest => ({
  profile: validProfile(overrides),
});

/** A planner with the given AI double, models and air client. */
export const planner = (ai: GenAi, models = ['gemini-test'], air: AirClient = fakeAir()) =>
  createPlanner({ ai, models, air });

/** Matches a planning failure: a user-safe AppError with the given HTTP status. */
export const appError = (status: number) => ({ name: 'AppError', status });
