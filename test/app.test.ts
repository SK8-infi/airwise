import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppError } from '../src/core/errors.ts';
import { createApp } from '../src/http/app.ts';
import { validProfile } from './helpers.ts';
import { LIMITS, setup } from './support/app.ts';

describe('POST /api/plan', () => {
  it('returns a plan for a valid request', async () => {
    const { calls, post } = setup();
    const response = await post({ profile: validProfile({ notes: undefined }) });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { plan: { title: 'Plan' } });
    assert.equal(calls[0].request.profile.notes, '', 'defaults are applied before planning');
    assert.ok(
      calls[0].options?.signal instanceof AbortSignal,
      'client disconnects can cancel the AI call',
    );
  });

  it('returns field-level messages for invalid input', async () => {
    const { calls, post } = setup();
    const response = await post({ profile: validProfile({ people: 0, location: '' }) });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: 'Some details need attention.',
      fields: {
        people: 'Enter at least one person.',
        location: 'Enter your city or town.',
      },
    });
    assert.equal(calls.length, 0);
  });

  it('rejects malformed JSON, other content types and oversized bodies', async () => {
    const { post } = setup();
    assert.equal((await post('{"profile":')).status, 400);
    assert.deepEqual((await (await post([])).json()).fields, {
      request: 'Invalid input: expected object, received array',
    });
    assert.equal(
      (await post('profile=1', { 'content-type': 'application/x-www-form-urlencoded' })).status,
      415,
    );
    const huge = await post({ profile: validProfile({ notes: 'x'.repeat(70_000) }) });
    assert.equal(huge.status, 413);
  });

  it('rate-limits each client', async () => {
    const { post } = setup({ rateLimitPerMinute: 1 });
    assert.equal((await post({ profile: validProfile() })).status, 200);
    const limited = await post({ profile: validProfile() });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  });

  it('caps plan requests across all clients to protect the AI quota', async () => {
    const { post } = setup({ globalRateLimitPerMinute: 2, trustedProxies: 1 });
    const from = (ip: string) => ({ 'content-type': 'application/json', 'x-forwarded-for': ip });
    assert.equal((await post({ profile: validProfile() }, from('203.0.113.1'))).status, 200);
    assert.equal((await post({ profile: validProfile() }, from('203.0.113.2'))).status, 200);
    assert.equal((await post({ profile: validProfile() }, from('203.0.113.3'))).status, 429);
  });

  it('refuses requests that browsers mark as coming from another site', async () => {
    const { calls, post } = setup();
    for (const site of ['cross-site', 'same-site']) {
      const response = await post(
        { profile: validProfile() },
        { 'content-type': 'application/json', 'sec-fetch-site': site },
      );
      assert.equal(response.status, 403, site);
    }
    const own = await post(
      { profile: validProfile() },
      { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    );
    assert.equal(own.status, 200);
    assert.equal(calls.length, 1);
  });

  it('also refuses foreign origins, for browsers that do not send Sec-Fetch-Site', async () => {
    const { calls, post } = setup();
    for (const origin of ['https://evil.example', 'null', 'not a url', 'http://localhost:8081']) {
      const response = await post(
        { profile: validProfile() },
        { 'content-type': 'application/json', origin },
      );
      assert.equal(response.status, 403, origin);
    }
    const own = await post(
      { profile: validProfile() },
      { 'content-type': 'application/json', origin: 'http://localhost' },
    );
    assert.equal(own.status, 200);
    assert.equal(calls.length, 1);
  });

  it('keeps plans out of every cache', async () => {
    const response = await setup().post({ profile: validProfile() });
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });

  it('rejects prototype-pollution keys instead of copying them', async () => {
    const response = await setup().post(
      `{"profile":${JSON.stringify(validProfile())},"__proto__":{"admin":true}}`,
    );
    assert.equal(response.status, 400);
    assert.equal((Object.prototype as Record<string, unknown>).admin, undefined);
  });

  it('passes planner errors through with their safe message', async () => {
    const { logs, post } = setup({
      createPlan: async () => {
        throw new AppError(503, 'The planner is busy right now.', { cause: new Error('quota') });
      },
    });
    const response = await post({ profile: validProfile() });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'The planner is busy right now.' });
    assert.equal(logs[0].severity, 'ERROR');
    assert.match(String(logs[0].error), /quota/);
  });

  it('logs causes that are not Error objects as text', async () => {
    const { logs, post } = setup({
      createPlan: async () => {
        throw new AppError(502, 'The AI planner is unavailable.', { cause: 'socket hang up' });
      },
    });
    const response = await post({ profile: validProfile() });
    assert.equal(response.status, 502);
    assert.equal(logs[0].error, 'socket hang up');
  });

  it('hides unexpected errors from clients but logs them with the request ID', async () => {
    const { logs, post } = setup({
      createPlan: async () => {
        throw new Error('database password leaked in message');
      },
    });
    const response = await post({ profile: validProfile() });
    const body = await response.text();
    assert.equal(response.status, 500);
    assert.doesNotMatch(body, /password/);
    assert.equal(logs[0].requestId, response.headers.get('x-request-id'));
    assert.match(String(logs[0].error), /database password/);
  });

  it('logs structured JSON to stderr by default, as Cloud Logging expects', async (t) => {
    const stderr = t.mock.method(console, 'error', () => {});
    const failing = { createPlan: async () => Promise.reject(new Error('boom')) };
    const response = await createApp({ planner: failing, ...LIMITS }).request('/api/plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ profile: validProfile() }),
    });
    assert.equal(response.status, 500);
    assert.equal(JSON.parse(stderr.mock.calls[0].arguments[0]).severity, 'ERROR');
  });
});
