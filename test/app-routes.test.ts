/** Every route besides the plan API: health, 405 and 404 answers, static files and headers. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setup } from './support/app.ts';

describe('other routes', () => {
  it('reports health', async () => {
    const response = await setup().app.request('/api/health');
    assert.deepEqual(await response.json(), { status: 'ok' });
    assert.ok(response.headers.get('x-request-id'), 'API responses carry a request ID for logs');
  });

  it('answers other methods on the plan endpoint with 405 and the allowed method', async () => {
    const response = await setup().app.request('/api/plan');
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'POST');
    assert.deepEqual(await response.json(), { error: 'Use POST to request a plan.' });
  });

  it('returns JSON 404s for unknown API routes', async () => {
    const response = await setup().app.request('/api/unknown');
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found.' });
  });

  it('serves the app with strict security headers', async () => {
    const response = await setup().app.request('/');
    const header = (name: string) => response.headers.get(name) ?? '';

    assert.equal(response.status, 200);
    assert.match(header('content-type'), /text\/html/);
    assert.match(await response.text(), /<html lang="en">/);
    assert.equal(
      header('content-security-policy'),
      "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'",
    );
    assert.equal(header('x-frame-options'), 'DENY');
    assert.equal(header('x-content-type-options'), 'nosniff');
    assert.equal(header('referrer-policy'), 'no-referrer');
    assert.equal(header('cross-origin-embedder-policy'), 'require-corp');
    const denied = header('permissions-policy').split(', ');
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'browsing-topics']) {
      assert.ok(denied.includes(`${feature}=()`), feature);
    }
    assert.equal(header('strict-transport-security'), 'max-age=63072000; includeSubDomains');
  });

  it('publishes a security.txt that says how to report vulnerabilities (RFC 9116)', async () => {
    const response = await setup().app.request('/.well-known/security.txt');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /^text\/plain/);
    const text = await response.text();
    assert.match(text, /^Contact: https:\/\//m);
    const expires = Date.parse(text.match(/^Expires: (.+)$/m)?.[1] ?? '');
    assert.ok(expires > Date.now() && expires < Date.now() + 366 * 864e5, 'expires within a year');
  });

  it('lets browsers revalidate static files cheaply', async () => {
    const { app } = setup();
    const first = await app.request('/css/base.css');
    assert.equal(first.headers.get('cache-control'), 'no-cache');
    const etag = first.headers.get('etag');
    const second = await app.request('/css/base.css', { headers: { 'if-none-match': etag ?? '' } });
    assert.equal(second.status, 304);
  });

  it('compresses text responses', async () => {
    const response = await setup().app.request('/js/app.js', {
      headers: { 'accept-encoding': 'gzip' },
    });
    assert.equal(response.headers.get('content-encoding'), 'gzip');
  });

  it('never serves files outside the public folder', async () => {
    const { app } = setup();
    for (const path of ['/../src/core/config.ts', '/%2e%2e/package.json', '/..%2fpackage.json']) {
      const response = await app.request(path);
      assert.equal(response.status, 404, path);
    }
  });
});
