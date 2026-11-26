/** Builds the real Hono app around a test planner, with helpers to call it like a browser. */

import type { LogEntry } from '../../src/core/log.ts';
import { createApp } from '../../src/http/app.ts';
import type { PlanRequest } from '../../src/plan/schemas.ts';

/** The production defaults from src/core/config.ts. */
export const LIMITS = { rateLimitPerMinute: 10, globalRateLimitPerMinute: 120, trustedProxies: 0 };

/** What the stub planner was asked for. */
export interface PlannerCall {
  request: PlanRequest;
  options?: { signal?: AbortSignal };
}

/** The stub planner's answer, and any limits that differ from the defaults. */
export interface SetupOptions {
  createPlan?: (request: PlanRequest) => Promise<object>;
  rateLimitPerMinute?: number;
  globalRateLimitPerMinute?: number;
  trustedProxies?: number;
}

/** Builds the app around a stub planner and records planner calls and log entries. */
export function setup({
  createPlan = async () => ({ title: 'Plan' }),
  ...limits
}: SetupOptions = {}) {
  const calls: PlannerCall[] = [];
  const logs: LogEntry[] = [];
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
  /** Posts a plan request: an object is sent as JSON, a string as it is. */
  const post = (
    body: unknown,
    headers: Record<string, string> = { 'content-type': 'application/json' },
  ) =>
    app.request('/api/plan', {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { app, calls, logs, post };
}
