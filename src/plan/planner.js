/** Orchestrates a plan: live air, grounded prompt, Gemini with fallback, cache. */

import { createHash } from 'node:crypto';
import {
  ApiError,
  FinishReason,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
} from '@google/genai';
import { z } from 'zod';
import { describeAir } from '../air/exposure.js';
import { createCache } from '../core/cache.js';
import { AppError } from '../core/errors.js';
import { PlanRejected, planIssues } from './checks.js';
import { finalizePlan } from './finalize.js';
import { buildPrompt, SYSTEM_INSTRUCTION } from './prompt.js';
import { PLAN_JSON_SCHEMA, PlanSchema } from './schemas.js';
import { screenRequest } from './screen.js';

/** Blocks harmful prompts and answers explicitly, rather than relying on model defaults. */
const SAFETY_SETTINGS = [
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE }));

/** Reasons Gemini gives for deliberately withholding an answer. */
const WITHHELD = new Set([
  FinishReason.SAFETY,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.BLOCKLIST,
  FinishReason.SPII,
]);

/**
 * Creates the planning service: fetches live air quality for the household's location, asks
 * Gemini for a schema-constrained plan built on it, validates the answer, then adds the
 * computed air facts and swap impacts. When a model is overloaded, too slow or returns an
 * unusable plan, the next model in `models` is tried; if every model fails, the optional
 * `fallback` writes the plan from rules instead (new plans only: rules cannot apply feedback).
 * @param {object} options
 * @param {{ models: Pick<import('@google/genai').Models, 'generateContent'> }} options.ai
 *   Google Gen AI client, or a test double with the same shape
 * @param {string[]} options.models Gemini model IDs in order of preference
 * @param {{ report: (location: string, options?: { signal?: AbortSignal }) => Promise<import('../air/client.js').AirReport> }} options.air
 *   live air-quality client (src/air/client.js), or a test double
 * @param {import('../core/cache.js').Cache<Written>} [options.cache] reuses plans for
 *   identical prompts (identical air readings included)
 * @param {(profile: import('./schemas.js').Profile, report: import('../air/client.js').AirReport) => import('./schemas.js').Plan} [options.fallback]
 *   writes a plan without AI (src/plan/rules.js)
 * @param {import('../core/log.js').Logger} [options.log] records when the fallback is used
 */
export function createPlanner({ ai, models, air, cache = createCache(), fallback, log }) {
  /**
   * Asks one model for a plan and checks it against the air facts.
   * @param {string} model
   * @param {string} prompt
   * @param {import('../air/exposure.js').AirSummary} facts
   * @param {AbortSignal} [signal]
   * @returns {Promise<import('./schemas.js').Plan>}
   */
  async function ask(model, prompt, facts, signal) {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseJsonSchema: PLAN_JSON_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        safetySettings: SAFETY_SETTINGS,
        abortSignal: signal,
      },
    });
    const finish = response.candidates?.[0]?.finishReason;
    if (response.promptFeedback?.blockReason || (finish && WITHHELD.has(finish))) {
      throw new AppError(422, 'This request could not be planned. Please rephrase your details.');
    }
    const plan = PlanSchema.parse(JSON.parse(response.text ?? ''));
    const issues = planIssues(plan, facts);
    if (issues.length > 0) throw new PlanRejected(issues);
    return plan;
  }

  /**
   * Tries each model in turn until one returns a valid, consistent plan. When the checks
   * reject a plan, the next model is told exactly what was wrong (a repair prompt).
   * @param {string} prompt
   * @param {import('../air/exposure.js').AirSummary} facts
   * @param {AbortSignal} [signal]
   * @returns {Promise<Written>}
   */
  async function generate(prompt, facts, signal) {
    let failure;
    let repair = '';
    for (const model of models) {
      try {
        return { plan: await ask(model, prompt + repair, facts, signal), author: model };
      } catch (error) {
        failure = error;
        if (signal?.aborted || !worthRetrying(error)) break;
        if (error instanceof PlanRejected) {
          repair = `\n\nA previous answer was rejected. Fix these problems: ${error.message}`;
        }
      }
    }
    throw toAppError(failure);
  }

  /**
   * The plan for a request: from the cache, from Gemini, or from rules when Gemini fails.
   * @param {import('./schemas.js').PlanRequest} request
   * @param {import('../air/client.js').AirReport} report
   * @param {AbortSignal} [signal]
   * @returns {Promise<Written>}
   */
  async function write(request, report, signal) {
    const prompt = buildPrompt(request, report);
    const key = createHash('sha256').update(prompt).digest('base64url');
    const cached = cache.get(key);
    if (cached) return cached;
    try {
      const written = await generate(prompt, describeAir(report), signal);
      cache.set(key, written);
      return written;
    } catch (error) {
      const blocked = /** @type {AppError} */ (error).status === 422;
      if (!fallback || request.refine || blocked || signal?.aborted) throw error;
      const cause = String(/** @type {AppError} */ (error).cause);
      log?.({ severity: 'ERROR', message: 'Gemini unavailable; plan written by rules', cause });
      return { plan: fallback(request.profile, report), author: 'rules' };
    }
  }

  return {
    /**
     * @param {import('./schemas.js').PlanRequest} request a validated plan request
     * @param {{ signal?: AbortSignal }} [options] `signal` cancels the air lookup and the
     *   Gemini call, e.g. when the client disconnects
     */
    async createPlan(request, { signal } = {}) {
      const report = await air.report(request.profile.location, { signal });
      const { plan, author } = await write(request, report, signal);
      return finalizePlan(plan, request.profile, report, author, screenRequest(request));
    },
  };
}

/**
 * Whether another model could succeed where this one failed.
 * @param {unknown} error
 */
function worthRetrying(error) {
  if (error instanceof AppError) return false; // A blocked prompt is blocked everywhere.
  if (error instanceof ApiError) return error.status >= 500 || [408, 429].includes(error.status);
  return true; // Timeouts, network errors and unusable output.
}

/**
 * Maps SDK, network and validation failures to safe, user-facing errors. The original
 * error is kept as `cause` for server-side logs.
 * @param {unknown} error
 */
function toAppError(error) {
  if (error instanceof AppError) return error;
  /** @type {(status: import('../core/errors.js').StatusCode, message: string) => AppError} */
  const fail = (status, message) => new AppError(status, message, { cause: error });
  const status = error instanceof ApiError ? error.status : undefined;
  if (
    error instanceof SyntaxError ||
    error instanceof z.ZodError ||
    error instanceof PlanRejected
  ) {
    return fail(502, 'The AI returned an incomplete plan. Please try again.');
  }
  if ((error instanceof Error && error.name === 'AbortError') || status === 504) {
    return fail(504, 'The AI took too long to respond. Please try again.');
  }
  if (status === 429 || status === 503) {
    return fail(503, 'The planner is busy right now. Please try again in a minute.');
  }
  return fail(502, 'The AI planner is unavailable right now. Please try again shortly.');
}

/** @typedef {{ plan: import('./schemas.js').Plan, author: string }} Written a plan and the model (or "rules") that wrote it */
