import { readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { expect, test, type APIRequestContext } from './support/test';
import { splashScreens } from './fixtures/splash';

type Manifest = Record<string, unknown> & {
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};

async function precacheUrls(request: APIRequestContext) {
  const response = await request.get('/sw.js');
  expect(response.status()).toBe(200);
  const source = await response.text();
  return [...source.matchAll(/\{url:"([^"]+)",revision:(?:"[^"]*"|null)\}/g)].map(
    (match) => match[1]!,
  );
}

test('the manifest has the u0 values', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const response = await request.get(href!);
  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as Manifest;
  expect(manifest).toMatchObject({
    name: 'Bayanihan',
    short_name: 'Bayanihan',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0F766E',
    theme_color: '#FAFAF9',
    lang: 'en',
    dir: 'ltr',
  });
  expect(manifest.icons).toEqual([
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    {
      src: '/icons/icon-maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ]);
  for (const icon of manifest.icons) {
    const file = await request.get(icon.src);
    expect(file.status(), icon.src).toBe(200);
    expect(file.headers()['content-type']).toBe('image/png');
  }
});

test('the page links the iPhone icon, title and startup images', async ({ page, request }) => {
  await page.goto('/');
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect(touch).toBe('/icons/apple-touch-icon-180.png');
  expect((await request.get(touch!)).status()).toBe(200);
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    'content',
    'Bayanihan',
  );
  await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute(
    'content',
    'default',
  );

  const links = await page
    .locator('link[rel="apple-touch-startup-image"]')
    .evaluateAll((nodes) =>
      nodes.map((node) => [node.getAttribute('href'), node.getAttribute('media')]),
    );
  expect(links).toEqual(
    splashScreens.map(({ width, height, ratio }) => [
      `/icons/splash/iphone-${width}x${height}.png`,
      `screen and (device-width: ${width / ratio}px) and (device-height: ${height / ratio}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`,
    ]),
  );
  for (const [href] of links) {
    const file = await request.get(href!);
    expect(file.status(), href!).toBe(200);
    expect(file.headers()['content-type']).toBe('image/png');
  }
});

test('the served page has no inline script and names its build', async ({ request }) => {
  const html = await (await request.get('/')).text();
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  expect(scripts.length).toBeGreaterThan(0);
  for (const [, attributes, body] of scripts) {
    expect(attributes).toMatch(/\bsrc="/);
    expect(body!.trim()).toBe('');
  }
  expect(html).toMatch(/<meta name="app-build" content="[^"%]+"/);
});

test('the service worker precaches the shell and no icons, splash images or other subsets', async ({
  request,
}) => {
  const urls = await precacheUrls(request);
  expect(urls).toContain('index.html');
  expect(urls).toContain('favicon.svg');
  expect(urls).toContain('manifest.webmanifest');
  expect(urls.some((url) => /^assets\/index-[\w-]+\.js$/.test(url))).toBe(true);
  expect(urls.some((url) => /^assets\/index-[\w-]+\.css$/.test(url))).toBe(true);
  expect(urls.some((url) => /plus-jakarta-sans-latin-wght-normal-[\w-]+\.woff2$/.test(url))).toBe(
    true,
  );
  expect(
    urls.some((url) => /plus-jakarta-sans-latin-ext-wght-normal-[\w-]+\.woff2$/.test(url)),
  ).toBe(true);
  for (const url of urls) {
    expect(url).not.toMatch(/^(\/|[a-z]+:)/i);
    expect(url).not.toMatch(/(^|\/)api\//);
    expect(url).not.toContain('icons/');
    expect(url).not.toContain('vietnamese');
    expect(url).not.toContain('licenses/');
  }
});

test('the precache stays under 520 KB as downloaded, gzip-compressed', async ({ request }) => {
  const urls = await precacheUrls(request);
  let raw = 0;
  let compressed = 0;
  for (const url of urls) {
    const response = await request.get(`/${url}`);
    expect(response.status(), url).toBe(200);
    const body = await response.body();
    raw += body.length;
    compressed += gzipSync(body, { level: 9 }).length;
  }
  console.log(
    `precache: ${(compressed / 1024).toFixed(1)} KB gzip, ${(raw / 1024).toFixed(1)} KB raw`,
  );
  expect(compressed).toBeLessThanOrEqual(520 * 1024);
});

// MapLibre is fetched the first time a map shows and kept by the browser's HTTP cache, never the precache.
test('the map chunk is not in the precache', async ({ request }) => {
  const urls = await precacheUrls(request);
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.filter((url) => /(^|\/)maplibre-[\w-]+\.(js|css|mjs)$/.test(url))).toEqual([]);
  expect(urls.filter((url) => /maplibre/i.test(url))).toEqual([]);
});

// Live chat needs a connection anyway; its chunk is fetched the first time a task chat can open.
test('the realtime chunk is not in the precache', async ({ request }) => {
  const urls = await precacheUrls(request);
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.filter((url) => /realtime|echo|pusher/i.test(url))).toEqual([]);
});

// A chunk left out by mistake would break that screen offline, so only the MapLibre and realtime files may be missing.
test('every other script and style the build makes is precached', async ({ request }) => {
  const urls = await precacheUrls(request);
  const built = readdirSync('dist/assets')
    .filter((file) => /\.(js|css)$/.test(file))
    .map((file) => `assets/${file}`);
  const mapFiles = built.filter((url) => /^assets\/maplibre-[\w-]+\.(js|css)$/.test(url));
  const realtimeFiles = built.filter((url) => /^assets\/realtime-[\w-]+\.js$/.test(url));
  expect(mapFiles.map((url) => url.split('.').pop()).sort()).toEqual(['css', 'js']);
  expect(
    built.filter(
      (url) => !mapFiles.includes(url) && !realtimeFiles.includes(url) && !urls.includes(url),
    ),
  ).toEqual([]);
});

test('the entry scripts stay under 200 KB gzip-compressed, with screens in their own files', async ({
  request,
}) => {
  const html = await (await request.get('/')).text();
  const scripts = [
    ...html.matchAll(
      /<script type="module"[^>]*\bsrc="([^"]+)"|<link rel="modulepreload"[^>]*\bhref="([^"]+)"/g,
    ),
  ].map((match) => match[1] ?? match[2]!);
  expect(scripts.length).toBeGreaterThan(0);
  let raw = 0;
  let compressed = 0;
  for (const src of scripts) {
    const body = await (await request.get(src)).body();
    raw += body.length;
    compressed += gzipSync(body, { level: 9 }).length;
  }
  console.log(
    `entry scripts: ${(compressed / 1024).toFixed(1)} KB gzip, ${(raw / 1024).toFixed(1)} KB raw`,
  );
  expect(compressed).toBeLessThan(200 * 1024);

  const urls = await precacheUrls(request);
  for (const name of ['BrowseScreen', 'MyTasksScreen', 'WalletScreen', 'MeScreen']) {
    expect(
      urls.some((url) => new RegExp(`^assets/${name}-[\\w-]+\\.js$`).test(url)),
      name,
    ).toBe(true);
    expect(
      scripts.some((src) => src.includes(`/${name}-`)),
      name,
    ).toBe(false);
  }
});

// Q2: both dictionaries load before the first screen from their own files, which the precache keeps for offline starts.
test('the entry scripts carry no dictionary, and both dictionaries are precached', async ({
  request,
}) => {
  const html = await (await request.get('/')).text();
  const scripts = [
    ...html.matchAll(
      /<script type="module"[^>]*\bsrc="([^"]+)"|<link rel="modulepreload"[^>]*\bhref="([^"]+)"/g,
    ),
  ].map((match) => match[1] ?? match[2]!);
  for (const src of scripts) {
    const body = (await (await request.get(src)).body()).toString();
    expect(body.includes('Neighbors helping neighbors in Dumaguete'), src).toBe(false);
    expect(body.includes('Tulong-tulong sa Dumaguete'), src).toBe(false);
  }
  const urls = await precacheUrls(request);
  for (const name of ['en', 'fil']) {
    const file = urls.find((url) => new RegExp(`^assets/${name}-[\\w-]+\\.js$`).test(url));
    expect(file, name).toBeTruthy();
    const body = (await (await request.get(`/${file}`)).body()).toString();
    console.log(
      `${name} dictionary: ${(gzipSync(Buffer.from(body), { level: 9 }).length / 1024).toFixed(1)} KB gzip`,
    );
  }
});

test('the service worker has no runtime caching and waits to be told to take over', async ({
  request,
}) => {
  const source = await (await request.get('/sw.js')).text();
  expect(source.match(/registerRoute\(/g)).toHaveLength(1);
  expect(source).toMatch(/registerRoute\(new \w+\.NavigationRoute\(/);
  expect(source).toContain('createHandlerBoundToURL("/index.html")');
  expect(source).not.toMatch(/NetworkFirst|CacheFirst|StaleWhileRevalidate|NetworkOnly|CacheOnly/);
  expect(source.match(/skipWaiting\(\)/g)).toHaveLength(1);
  expect(source).toContain('"SKIP_WAITING"');
});

test('Echo and pusher-js build into one realtime chunk that the first page does not load', async ({
  request,
}) => {
  const realtime = readdirSync('dist/assets').filter((file) => /^realtime-[\w-]+\.js$/.test(file));
  expect(realtime).toHaveLength(1);
  const body = await (await request.get(`/assets/${realtime[0]}`)).body();
  expect(body.toString()).toContain('pusher:subscribe');
  console.log(
    `realtime chunk: ${(gzipSync(body, { level: 9 }).length / 1024).toFixed(1)} KB gzip, ${(body.length / 1024).toFixed(1)} KB raw`,
  );

  const html = await (await request.get('/')).text();
  expect(html).not.toContain('realtime-');
  for (const file of readdirSync('dist/assets').filter((name) => /^index-[\w-]+\.js$/.test(name))) {
    const entry = (await (await request.get(`/assets/${file}`)).body()).toString();
    expect(entry, file).not.toContain('pusher:subscribe');
  }
});
