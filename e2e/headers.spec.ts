import { readdirSync } from 'node:fs';
import { cacheControl, securityHeaders } from '../deploy/headers.mjs';
import { expect, test } from './support/test';

// Runs only against nginx with the production config (npm run e2e:prod), never the preview server.
const security = securityHeaders({
  apiOrigin: 'http://localhost:8000',
  reverbOrigin: 'ws://localhost:8081',
  photoOrigin: 'http://localhost:8000',
  hstsMaxAge: 86400,
});
const hashedFile = readdirSync('dist/assets').find((name) => name.endsWith('.js'))!;
const workerFile = readdirSync('dist/assets').find((name) => name.endsWith('.mjs'))!;

const expectHeaders = (headers: Record<string, string>, cache: string) => {
  for (const [name, value] of Object.entries({ 'Cache-Control': cache, ...security })) {
    expect(headers[name.toLowerCase()], name).toBe(value);
  }
};

for (const [path, type] of [
  ['/', 'text/html'],
  ['/index.html', 'text/html'],
  ['/sw.js', 'javascript'],
  ['/manifest.webmanifest', 'application/manifest+json'],
] as const) {
  test(`${path} is never cached and carries every security header`, async ({ request }) => {
    const answer = await request.get(path);
    expect(answer.status()).toBe(200);
    expect(answer.headers()['content-type']).toContain(type);
    expectHeaders(answer.headers(), cacheControl.fresh);
  });
}

test('a built file is cached for a year as immutable, the map worker as JavaScript', async ({
  request,
}) => {
  const script = await request.get(`/assets/${hashedFile}`);
  expect(script.status()).toBe(200);
  expectHeaders(script.headers(), cacheControl.hashed);
  const worker = await request.get(`/assets/${workerFile}`);
  expect(worker.headers()['content-type']).toContain('text/javascript');
  expectHeaders(worker.headers(), cacheControl.hashed);
});

test('an app address falls back to the shell; a missing built file is a plain 404', async ({
  request,
}) => {
  const page = await request.get('/me/standing');
  expect(page.status()).toBe(200);
  expect(await page.text()).toContain('<div id="root">');
  expectHeaders(page.headers(), cacheControl.fresh);

  const missing = await request.get('/assets/missing-0000.js');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['content-type']).toContain('text/plain');
  expect(await missing.text()).not.toContain('<html');
  expectHeaders(missing.headers(), cacheControl.fresh);
});

test('a missing file at the root and an /api/ address are plain 404s, not the app shell', async ({
  request,
}) => {
  for (const path of ['/missing-0000.js', '/workbox-missing.js', '/api/v1/me']) {
    const answer = await request.get(path);
    expect(answer.status(), path).toBe(404);
    expect(answer.headers()['content-type'], path).toContain('text/plain');
    expect(await answer.text(), path).not.toContain('<html');
    expectHeaders(answer.headers(), cacheControl.fresh);
  }
  const helper = readdirSync('dist').find((name) => /^workbox-.*\.js$/.test(name))!;
  expect((await request.get(`/${helper}`)).status()).toBe(200);
});

test('text is sent compressed', async ({ request }) => {
  const answer = await request.get(`/assets/${hashedFile}`, {
    headers: { 'Accept-Encoding': 'gzip' },
  });
  expect(answer.headers()['content-encoding']).toBe('gzip');
});

test('under the policy the app starts, its service worker takes over, and nothing is blocked', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('main h1')).toBeVisible();
  if (test.info().project.name.includes('chromium')) {
    await expect
      .poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.ready).active), {
        timeout: 20_000,
      })
      .toBe(true);
  }
  await page.goto('/sign-in');
});
