/** Per-client and global request limits that cap abuse and AI spending. */

import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from '../core/errors.ts';

/** How many requests a client may make, per how long, and how clients are told apart. */
export interface RateLimitOptions {
  /** Requests allowed per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Identifies the client making a request. */
  key: (c: Context) => string;
  /** The most clients tracked at once; the oldest is forgotten first. */
  maxClients?: number;
  /** The clock (a test double in tests). */
  now?: () => number;
}

/**
 * Fixed-window rate limiter middleware. Memory is bounded: a client's window is replaced on
 * its first request after expiry, and the oldest client is evicted once `maxClients` is reached.
 */
export function rateLimiter({
  limit,
  windowMs,
  key,
  maxClients = 10_000,
  now = Date.now,
}: RateLimitOptions): MiddlewareHandler {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return async (c, next) => {
    const id = key(c);
    const time = now();
    let bucket = buckets.get(id);
    if (!bucket || bucket.resetAt <= time) {
      buckets.delete(id);
      if (buckets.size >= maxClients) {
        // Maps iterate in insertion order, so the first key is the oldest client.
        buckets.delete(buckets.keys().next().value as string);
      }
      bucket = { count: 0, resetAt: time + windowMs };
      buckets.set(id, bucket);
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      const retryAfter = String(Math.ceil((bucket.resetAt - time) / 1000));
      throw new AppError(
        429,
        'Too many plans in a short time. Please wait a minute and try again.',
        {
          headers: { 'Retry-After': retryAfter },
        },
      );
    }
    await next();
  };
}

/**
 * Builds the function that identifies a client for rate limiting. Each trusted proxy appends
 * the address it received the request from to X-Forwarded-For, so the client is the entry
 * `trustedProxies` places from the right; anything further left can be forged by the client.
 * Cloud Run alone adds one entry; an external Application Load Balancer in front adds two.
 * With no trusted proxies, or too few entries, the socket address is used.
 * @param trustedProxies proxy hops between the client and this server
 */
export const clientKey =
  (trustedProxies: number): ((c: Context) => string) =>
  (c) => {
    const hops = (c.req.header('x-forwarded-for') ?? '')
      .split(',')
      .map((hop) => hop.trim())
      .filter(Boolean);
    const forwarded = trustedProxies > 0 ? hops.at(-trustedProxies) : undefined;
    return forwarded || c.env?.incoming?.socket?.remoteAddress || 'unknown';
  };
