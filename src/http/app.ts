/** The HTTP layer: routes, security headers, request validation and error handling. */

import { fileURLToPath } from 'node:url';
import { type Context, type ErrorHandler, type Handler, Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import type { ZodError } from 'zod';
import { AppError } from '../core/errors.ts';
import { type Logger, log as structuredLog } from '../core/log.ts';
import { type PlanRequest, PlanRequestSchema } from '../plan/schemas.ts';
import { loadAssets, serveAssets } from './assets.ts';
import { clientKey, rateLimiter } from './rate-limit.ts';

// Read and compressed once per process, so serving a file costs no disk access or CPU.
const ASSETS = loadAssets(fileURLToPath(new URL('../../public', import.meta.url)));
const MAX_BODY_BYTES = 64 * 1024;
const MINUTE_MS = 60_000;
/** Rate-limit key shared by every client, for the global cap on AI requests. */
const ALL_CLIENTS = () => 'all-clients';

/** Browser features the app never uses, denied so that no injected or framed code can use them. */
const DENIED_FEATURES = [
  'accelerometer',
  'bluetooth',
  'browsingTopics',
  'camera',
  'displayCapture',
  'geolocation',
  'gyroscope',
  'hid',
  'idleDetection',
  'localFonts',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'publickeyCredentialsGet',
  'screenWakeLock',
  'serial',
  'usb',
  'xrSpatialTracking',
];

/** Strict same-origin policy. Trusted Types forbids DOM-XSS sinks such as innerHTML outright. */
const SECURITY_HEADERS = {
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    requireTrustedTypesFor: ["'script'"],
    trustedTypes: ["'none'"],
  },
  crossOriginEmbedderPolicy: 'require-corp',
  strictTransportSecurity: 'max-age=63072000; includeSubDomains',
  xFrameOptions: 'DENY',
  permissionsPolicy: Object.fromEntries(DENIED_FEATURES.map((feature) => [feature, []])),
};

/** What the HTTP layer needs from the planning service. */
export interface Planner {
  createPlan(request: PlanRequest, options?: { signal?: AbortSignal }): Promise<object>;
}

/** The app's collaborators and limits, from the validated configuration (src/core/config.ts). */
export interface AppOptions {
  planner: Planner;
  /** Plan requests allowed per client per minute. */
  rateLimitPerMinute: number;
  /** Plan requests allowed per minute in total, which caps AI spending across all clients. */
  globalRateLimitPerMinute: number;
  /** Proxy hops (such as Vercel or Cloud Run) in front of the server. */
  trustedProxies: number;
  log?: Logger;
}

/** Builds the HTTP app. Collaborators are injected so tests can substitute fakes. */
export function createApp({
  planner,
  rateLimitPerMinute,
  globalRateLimitPerMinute,
  trustedProxies,
  log = structuredLog,
}: AppOptions): Hono {
  const app = new Hono();
  app.use(secureHeaders(SECURITY_HEADERS));
  app.use('/api/*', requestId(), compress(), apiGuard);

  app.get('/api/health', (c) => c.json({ status: 'ok' }));

  app.post(
    '/api/plan',
    rateLimiter({ limit: rateLimitPerMinute, windowMs: MINUTE_MS, key: clientKey(trustedProxies) }),
    rateLimiter({ limit: globalRateLimitPerMinute, windowMs: MINUTE_MS, key: ALL_CLIENTS }),
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => {
        throw new AppError(413, 'That request is too large.');
      },
    }),
    planHandler(planner),
  );
  app.all('/api/plan', () => {
    throw new AppError(405, 'Use POST to request a plan.', { headers: { Allow: 'POST' } });
  });

  app.all('/api/*', () => {
    throw new AppError(404, 'Not found.');
  });
  app.use('*', serveAssets(ASSETS));

  app.onError(errorHandler(log));

  return app;
}

/**
 * Validates a plan request and asks the planner for a plan. The planner call is cancelled if
 * the client disconnects.
 */
function planHandler(planner: Planner): Handler {
  return async (c) => {
    const parsed = PlanRequestSchema.safeParse(await readJson(c));
    if (!parsed.success) {
      throw new AppError(400, 'Some details need attention.', {
        fields: fieldErrors(parsed.error),
      });
    }
    const plan = await planner.createPlan(parsed.data, { signal: c.req.raw.signal });
    return c.json({ plan });
  };
}

/**
 * Turns any error into a JSON response with a safe message. Unexpected errors become 500s, and
 * server-side failures are logged with the request ID and the original cause.
 */
function errorHandler(log: Logger): ErrorHandler {
  return (error, c) => {
    const failure =
      error instanceof AppError
        ? error
        : new AppError(500, 'Something went wrong. Please try again.', { cause: error });
    if (failure.status >= 500) {
      const { cause } = failure;
      log({
        severity: 'ERROR',
        message: failure.message,
        requestId: c.get('requestId'),
        error: cause instanceof Error ? cause.stack : String(cause),
      });
    }
    for (const [name, value] of Object.entries(failure.headers ?? {})) c.header(name, value);
    return c.json({ error: failure.message, fields: failure.fields }, failure.status);
  };
}

/**
 * Hardens every API response: plans are personal data, so no cache may store them, and the API
 * only serves this site's own pages, so browsers sending a request from another site are refused.
 */
const apiGuard: MiddlewareHandler = async (c, next) => {
  c.header('Cache-Control', 'no-store');
  if (fromAnotherSite(c)) throw new AppError(403, 'Requests from other sites are not allowed.');
  await next();
};

/**
 * Whether a browser marked the request as coming from another site. Current browsers send
 * Sec-Fetch-Site; the Origin header also covers older ones. Non-browser clients send neither.
 */
function fromAnotherSite(c: Context): boolean {
  const site = c.req.header('Sec-Fetch-Site');
  const origin = c.req.header('Origin');
  const foreignOrigin = origin !== undefined && URL.parse(origin)?.host !== new URL(c.req.url).host;
  return site === 'cross-site' || site === 'same-site' || foreignOrigin;
}

/** The request body as JSON, refusing other content types and malformed JSON. */
async function readJson(c: Context): Promise<unknown> {
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new AppError(415, 'Send the request as JSON.');
  }
  try {
    return await c.req.json();
  } catch {
    throw new AppError(400, 'The request body is not valid JSON.');
  }
}

/**
 * Keeps the first message per field, keyed by the name the form control uses.
 */
function fieldErrors(error: ZodError): Record<string, string> {
  // No prototype, so no field name can reach Object.prototype.
  const fields: Record<string, string> = Object.create(null);
  for (const { path, message } of error.issues)
    fields[String(path.at(-1) ?? 'request')] ??= message;
  return fields;
}
