/**
 * Asks Gemini for a plan: one model at a time, schema-constrained, checked against the air
 * facts, with a repair prompt for the next model when a plan is rejected and user-safe errors
 * when every model fails.
 */

import {
  ApiError,
  FinishReason,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
} from '@google/genai';
import { z } from 'zod';
import { AppError } from '../core/errors.js';
import { PlanRejected, planIssues } from './checks.js';
import { SYSTEM_INSTRUCTION } from './prompt.js';
import { PLAN_JSON_SCHEMA, PlanSchema } from './schemas.js';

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
 * @typedef {{ models: Pick<import('@google/genai').Models, 'generateContent'> }} GenAi Google
 *   Gen AI client, or a test double with the same shape
 * @typedef {{ prompt: string, facts: import('../air/exposure.js').AirSummary, signal?: AbortSignal }} Ask
 *   what to ask, the facts the answer must agree with, and a signal that cancels the call
 * @typedef {{ plan: import('./schemas.js').Plan, author: string }} Written a plan and the model
 *   (or "rules") that wrote it
 */

/**
 * Asks one model for a plan and checks it against the air facts.
 * @param {GenAi} ai
 * @param {string} model
 * @param {Ask} ask
 * @returns {Promise<import('./schemas.js').Plan>}
 */
async function askModel(ai, model, { prompt, facts, signal }) {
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
 * Tries each model in turn until one returns a valid, consistent plan. When the checks reject
 * a plan, the next model is told exactly what was wrong (a repair prompt).
 * @param {{ ai: GenAi, models: string[] }} gemini the client and the models, in order
 * @param {Ask} ask
 * @returns {Promise<Written>}
 */
export async function generatePlan({ ai, models }, ask) {
  let failure;
  let repair = '';
  for (const model of models) {
    try {
      return {
        plan: await askModel(ai, model, { ...ask, prompt: ask.prompt + repair }),
        author: model,
      };
    } catch (error) {
      failure = error;
      if (ask.signal?.aborted || !worthRetrying(error)) break;
      if (error instanceof PlanRejected) {
        repair = `\n\nA previous answer was rejected. Fix these problems: ${error.message}`;
      }
    }
  }
  throw toAppError(failure);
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
 * Maps SDK, network and validation failures to safe, user-facing errors. The original error
 * is kept as `cause` for server-side logs.
 * @param {unknown} error
 */
function toAppError(error) {
  if (error instanceof AppError) return error;
  /** @type {(status: import('../core/errors.js').StatusCode, message: string) => AppError} */
  const fail = (status, message) => new AppError(status, message, { cause: error });
  const status = error instanceof ApiError ? error.status : undefined;
  const unusable = [SyntaxError, z.ZodError, PlanRejected].some((type) => error instanceof type);
  if (unusable) return fail(502, 'The AI returned an incomplete plan. Please try again.');
  if ((error instanceof Error && error.name === 'AbortError') || status === 504) {
    return fail(504, 'The AI took too long to respond. Please try again.');
  }
  if (status === 429 || status === 503) {
    return fail(503, 'The planner is busy right now. Please try again in a minute.');
  }
  return fail(502, 'The AI planner is unavailable right now. Please try again shortly.');
}
