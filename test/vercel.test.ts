import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// A fake key with the right shape; the module reads the environment when it is imported.
process.env.GEMINI_API_KEY = 'AQ.test-vercel-function-key';
process.env.TRUSTED_PROXIES = '1';
const vercel = await import('../src/vercel.ts');

describe('Vercel function', () => {
  it('serves the page with the app’s own security headers', async () => {
    const response = await vercel.GET(new Request('https://airwise.example/'));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /^text\/html/);
    assert.match(response.headers.get('content-security-policy') ?? '', /require-trusted-types/);
    assert.match(await response.text(), /<title>/);
  });

  it('serves assets and the API, and refuses cross-site plan requests', async () => {
    const security = await vercel.GET(
      new Request('https://airwise.example/.well-known/security.txt'),
    );
    assert.equal(security.status, 200);
    const health = await vercel.GET(new Request('https://airwise.example/api/health'));
    assert.deepEqual(await health.json(), { status: 'ok' });
    const crossSite = await vercel.POST(
      new Request('https://airwise.example/api/plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
        body: '{}',
      }),
    );
    assert.equal(crossSite.status, 403);
  });

  it('answers every method through the same app, and keeps the key out of the environment', async () => {
    for (const method of ['DELETE', 'HEAD', 'OPTIONS', 'PATCH', 'PUT']) {
      assert.equal(typeof vercel[method as keyof typeof vercel], 'function', method);
    }
    const put = await vercel.PUT(
      new Request('https://airwise.example/api/plan', { method: 'PUT' }),
    );
    assert.equal(put.status, 405);
    assert.equal(process.env.GEMINI_API_KEY, undefined);
  });
});
