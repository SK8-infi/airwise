/** Orchestrates a plan: live air, grounded prompt, Gemini or the rules fallback, cache. */

import { createHash } from 'node:crypto';
import type { AirClient, AirReport } from '../air/client.ts';
import { describeAir } from '../air/exposure.ts';
import { type Cache, createCache } from '../core/cache.ts';
import type { AppError } from '../core/errors.ts';
import type { Logger } from '../core/log.ts';
import { type FinalPlan, finalizePlan } from './finalize.ts';
import { type GenAi, generatePlan, type Written } from './gemini.ts';
import { buildPrompt } from './prompt.ts';
import type { Plan, PlanRequest, Profile } from './schemas.ts';
import { screenRequest } from './screen.ts';

/** The planning service's collaborators (test doubles in tests). */
export interface PlannerOptions {
  /** Google Gen AI client. */
  ai: GenAi;
  /** Gemini model IDs in order of preference. */
  models: string[];
  /** Live air-quality client (src/air/client.ts). */
  air: AirClient;
  /** Reuses plans for identical prompts (identical air readings included). */
  cache?: Cache<Written>;
  /** Writes a plan without AI (src/plan/rules.ts) when every model fails. */
  fallback?: (profile: Profile, report: AirReport) => Plan;
  /** Records when the fallback is used. */
  log?: Logger;
}

/** The planning service. */
export interface Planner {
  /**
   * Plans for a validated request. `signal` cancels the air lookup and the Gemini call, for
   * example when the client disconnects.
   */
  createPlan(request: PlanRequest, options?: { signal?: AbortSignal }): Promise<FinalPlan>;
}

/**
 * Creates the planning service: fetches live air quality for the household's location, asks
 * Gemini for a plan built on it (src/plan/gemini.ts), then adds the computed air facts and swap
 * impacts. If every model fails, the optional `fallback` writes the plan from rules instead
 * (new plans only: rules cannot apply feedback).
 */
export function createPlanner({
  ai,
  models,
  air,
  cache = createCache(),
  fallback,
  log,
}: PlannerOptions): Planner {
  /** The plan for a request: from the cache, from Gemini, or from rules when Gemini fails. */
  async function write(
    request: PlanRequest,
    report: AirReport,
    signal?: AbortSignal,
  ): Promise<Written> {
    const prompt = buildPrompt(request, report);
    const key = createHash('sha256').update(prompt).digest('base64url');
    const cached = cache.get(key);
    if (cached) return cached;
    try {
      const written = await generatePlan(
        { ai, models },
        { prompt, facts: describeAir(report), signal },
      );
      cache.set(key, written);
      return written;
    } catch (error) {
      const failure = error as AppError;
      if (!fallback || request.refine || failure.status === 422 || signal?.aborted) throw error;
      const cause = String(failure.cause);
      log?.({ severity: 'ERROR', message: 'Gemini unavailable; plan written by rules', cause });
      return { plan: fallback(request.profile, report), author: 'rules' };
    }
  }

  return {
    async createPlan(request, { signal } = {}) {
      const report = await air.report(request.profile.location, { signal });
      const { plan, author } = await write(request, report, signal);
      const screening = screenRequest(request);
      return finalizePlan(plan, { profile: request.profile, report, author, screening });
    },
  };
}
