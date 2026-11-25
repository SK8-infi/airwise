/**
 * Composition root: reads the configuration and wires the Gemini client, the air client, the
 * planner and the HTTP app together. Shared by the long-running server (src/server.js) and the
 * serverless function (api/index.js), so both run exactly the same application.
 */

import { GoogleGenAI } from '@google/genai';
import { createAirClient } from './air/client.js';
import { loadConfig } from './core/config.js';
import { createLogger } from './core/log.js';
import { createApp } from './http/app.js';
import { createPlanner } from './plan/planner.js';
import { rulesPlan } from './plan/rules.js';

/**
 * Builds the application from the environment.
 * @param {NodeJS.ProcessEnv} [env]
 */
export function createAirWise(env = process.env) {
  const config = loadConfig(env);
  // The key now lives only in the Gemini client: drop it from the environment so no dependency,
  // child process or crash report can read it there, and mask it in every log line.
  delete env.GEMINI_API_KEY;
  const log = createLogger({ secrets: [config.apiKey] });
  const ai = new GoogleGenAI({
    apiKey: config.apiKey,
    // Per-attempt deadline, also sent to Gemini so it stops work that would arrive too late.
    // Failures are retried on the next configured model rather than on the same one.
    httpOptions: { timeout: 30_000 },
  });
  const app = createApp({
    planner: createPlanner({
      ai,
      models: config.models,
      air: createAirClient(),
      fallback: rulesPlan,
      log,
    }),
    rateLimitPerMinute: config.rateLimitPerMinute,
    globalRateLimitPerMinute: config.globalRateLimitPerMinute,
    trustedProxies: config.trustedProxies,
    log,
  });
  return { app, config, log };
}
