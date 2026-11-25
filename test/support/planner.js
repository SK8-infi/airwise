/** Builds a planner around test doubles, and matches the errors it throws. */

import { createPlanner } from '../../src/plan/planner.ts';
import { fakeAir, validProfile } from '../helpers.js';

/** A plan request for a valid profile, with optional overrides. */
export const request = (overrides = {}) => ({ profile: validProfile(overrides) });

/** A planner with the given AI double, models and air client. */
export const planner = (ai, models = ['gemini-test'], air = fakeAir()) =>
  createPlanner({ ai, models, air });

/** Matches a planning failure: a user-safe AppError with the given HTTP status. */
export const appError = (status) => ({ name: 'AppError', status });
