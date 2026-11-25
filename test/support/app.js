/** Builds the real Hono app around a test planner, with helpers to call it like a browser. */

import { createApp } from '../../src/http/app.js';

/** The production defaults from src/core/config.js. */
export const LIMITS = { rateLimitPerMinute: 10, globalRateLimitPerMinute: 120, trustedProxies: 0 };

/** Builds the app around a stub planner and records planner calls and log entries. */
export function setup({ createPlan = async () => ({ title: 'Plan' }), ...limits } = {}) {
  const calls = [];
  const logs = [];
  const app = createApp({
    planner: {
      createPlan: async (request, options) => {
        calls.push({ request, options });
        return createPlan(request);
      },
    },
    ...LIMITS,
    ...limits,
    log: (entry) => logs.push(entry),
  });
  /** @param {unknown} body @param {Record<string, string>} [headers] */
  const post = (body, headers = { 'content-type': 'application/json' }) =>
    app.request('/api/plan', {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { app, calls, logs, post };
}
