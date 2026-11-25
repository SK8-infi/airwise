/** Orchestrates a plan: live air, grounded prompt, Gemini or the rules fallback, cache. */

import { createHash } from 'node:crypto';
import { describeAir } from '../air/exposure.js';
import { createCache } from '../core/cache.js';
import { finalizePlan } from './finalize.js';
import { generatePlan } from './gemini.js';
import { buildPrompt } from './prompt.js';
import { screenRequest } from './screen.js';

/**
 * @typedef {import('./gemini.js').Written} Written
 * @typedef {import('../air/client.js').AirReport} AirReport
 * @typedef {import('./schemas.js').PlanRequest} PlanRequest
 */

/**
 * Creates the planning service: fetches live air quality for the household's location, asks
 * Gemini for a plan built on it (src/plan/gemini.js), then adds the computed air facts and swap
 * impacts. If every model fails, the optional `fallback` writes the plan from rules instead
 * (new plans only: rules cannot apply feedback).
 * @param {object} options
 * @param {import('./gemini.js').GenAi} options.ai Google Gen AI client, or a test double
 * @param {string[]} options.models Gemini model IDs in order of preference
 * @param {{ report: (location: string, options?: { signal?: AbortSignal }) => Promise<AirReport> }} options.air
 *   live air-quality client (src/air/client.js), or a test double
 * @param {import('../core/cache.js').Cache<Written>} [options.cache] reuses plans for
 *   identical prompts (identical air readings included)
 * @param {(profile: import('./schemas.js').Profile, report: AirReport) => import('./schemas.js').Plan} [options.fallback]
 *   writes a plan without AI (src/plan/rules.js)
 * @param {import('../core/log.js').Logger} [options.log] records when the fallback is used
 */
export function createPlanner({ ai, models, air, cache = createCache(), fallback, log }) {
  /**
   * The plan for a request: from the cache, from Gemini, or from rules when Gemini fails.
   * @param {PlanRequest} request
   * @param {AirReport} report
   * @param {AbortSignal} [signal]
   * @returns {Promise<Written>}
   */
  async function write(request, report, signal) {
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
      const failure = /** @type {import('../core/errors.js').AppError} */ (error);
      if (!fallback || request.refine || failure.status === 422 || signal?.aborted) throw error;
      const cause = String(failure.cause);
      log?.({ severity: 'ERROR', message: 'Gemini unavailable; plan written by rules', cause });
      return { plan: fallback(request.profile, report), author: 'rules' };
    }
  }

  return {
    /**
     * @param {PlanRequest} request a validated plan request
     * @param {{ signal?: AbortSignal }} [options] `signal` cancels the air lookup and the
     *   Gemini call, e.g. when the client disconnects
     */
    async createPlan(request, { signal } = {}) {
      const report = await air.report(request.profile.location, { signal });
      const { plan, author } = await write(request, report, signal);
      const screening = screenRequest(request);
      return finalizePlan(plan, { profile: request.profile, report, author, screening });
    },
  };
}
