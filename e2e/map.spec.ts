import { feed, myTask } from './fixtures/tasks';
import { expect, test } from './support/test';

const isMapChunk = (url: string) => /\/assets\/maplibre-(?!gl-worker)[\w-]+\.js$/.test(url);

test('the map chunk loads only when a map surface opens', async ({ page }) => {
  const chunks: string[] = [];
  page.on('request', (request) => {
    if (isMapChunk(request.url())) chunks.push(request.url());
  });
  await page.goto('/me');
  await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
  expect(chunks).toEqual([]);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Map of approximate task areas' })).toBeVisible();
  await expect.poll(() => chunks.length).toBeGreaterThan(0);
});

test('an area on the full map opens its card, and the card opens the task', async ({ page }) => {
  await page.goto('/?view=map');
  const first = feed[0]!;
  const area = page.getByRole('button', {
    name: new RegExp(`^${first.barangay.name}: ${first.title}`),
  });
  await area.focus();
  await expect(area).toBeVisible();
  await page.keyboard.press('Enter');
  const card = page.getByRole('group', { name: 'Selected area' }).getByRole('article');
  await expect(card).toBeVisible();
  await card.getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${first.ulid}$`));
});

test('after using the map, no tile, style or glyph is kept in Cache Storage', async ({ page }) => {
  await page.goto('/?view=map');
  await expect(page.getByRole('region', { name: 'Map of approximate task areas' })).toBeVisible();
  await page.waitForTimeout(1500);
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
    }
    return urls;
  });
  expect(cached.filter((url) => /openfreemap|\.pbf|\/styles\/|\/fonts\//.test(url))).toEqual([]);
});

test('the task page shows the area in words when the tile host is down', async ({
  page,
  context,
}) => {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ status: 503, body: '' }),
  );
  const first = feed[0]!;
  await page.goto(`/tasks/${first.ulid}`);
  await expect(page.getByText(`Approximate area in ${first.barangay.name}`)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Map of approximate task areas' })).toHaveCount(0);
});

test('no request to the tile host carries a position, on any map surface', async ({ page }) => {
  const tileUrls: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://tiles.openfreemap.org')) tileUrls.push(request.url());
  });
  await page.goto('/?view=map');
  await expect(page.getByRole('region', { name: 'Map of approximate task areas' })).toBeVisible();
  await expect.poll(() => tileUrls.length, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.goto(`/tasks/${feed[0]!.ulid}`);
  await expect(page.getByText(`Approximate area in ${feed[0]!.barangay.name}`)).toBeVisible();
  // The poster's own page shows the landmark in words and draws no map.
  await page.goto(`/tasks/${myTask.ulid}`);
  await expect(page.getByText('Green gate across the chapel')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Map of approximate task areas' })).toHaveCount(0);
  expect(tileUrls.length).toBeGreaterThan(0);
  const positions = [myTask.location, ...feed.map((task) => task.approx_location)].flatMap((at) => [
    String(at.lat),
    String(at.lng),
  ]);
  expect(tileUrls.filter((url) => positions.some((part) => url.includes(part)))).toEqual([]);
});

test('the built map starts its worker and loads, with no offline line while online', async ({
  page,
}) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    // WebKit runs with service workers blocked (playwright.config.ts) and says so in the console.
    if (message.text() === 'Service Worker registration blocked by Playwright') return;
    if (/worker/i.test(message.text()) || message.type() === 'error') problems.push(message.text());
  });
  // The 'worker' event can come before a listener sees it when the machine is busy, so read the
  // workers the page still has once the map has loaded, as well as any the event reported.
  const reported: string[] = [];
  page.on('worker', (worker) => reported.push(worker.url()));
  await page.goto('/?view=map');
  const region = page.getByRole('region', { name: 'Map of approximate task areas' });
  await expect(region.locator('[data-map="loaded"]')).toHaveCount(1, { timeout: 15_000 });
  const workers = () => [
    ...new Set([...reported, ...page.workers().map((worker) => worker.url())]),
  ];
  await expect
    .poll(() =>
      workers().filter((url) =>
        /^http:\/\/localhost:\d+\/assets\/maplibre-gl-worker-[\w-]+\.mjs$/.test(url),
      ),
    )
    .not.toEqual([]);
  expect(workers().filter((url) => url.startsWith('blob:'))).toEqual([]);
  await expect(page.getByText('The map needs a connection. The list still works.')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('map attribution stays visible and reachable, with nothing focusable hidden from screen readers', async ({
  page,
}) => {
  await page.goto('/?view=map');
  const region = page.getByRole('region', { name: 'Map of approximate task areas' });
  await expect(region.locator('[data-map="loaded"]')).toHaveCount(1, { timeout: 15_000 });
  const credit = region.getByRole('link', { name: 'OpenStreetMap contributors' });
  await expect(credit).toBeVisible();
  await expect(credit).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
  await expect(region.getByRole('link', { name: 'OpenFreeMap' })).toBeVisible();
  await expect(page.locator('.maplibregl-ctrl-attrib')).toHaveCount(0);
  const hiddenFocusable = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-hidden="true"]')].flatMap((box) =>
      [...box.querySelectorAll('a[href], button, [tabindex]:not([tabindex="-1"])')].map((el) =>
        el.outerHTML.slice(0, 80),
      ),
    ),
  );
  expect(hiddenFocusable).toEqual([]);

  await page.goto(`/tasks/${feed[0]!.ulid}`);
  await expect(
    page.getByRole('region', { name: 'Map of approximate task areas' }).getByRole('link', {
      name: 'OpenStreetMap contributors',
    }),
  ).toBeVisible();
});

test('a phone without WebGL gets the fallback line instead of a broken map', async ({ page }) => {
  await page.addInitScript(() => {
    const proto = HTMLCanvasElement.prototype;
    const getContext = Reflect.get(proto, 'getContext') as (...args: unknown[]) => unknown;
    Reflect.set(proto, 'getContext', function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (String(args[0]).startsWith('webgl')) return null;
      return Reflect.apply(getContext, this, args);
    });
  });
  await page.goto('/?view=map');
  const region = page.getByRole('region', { name: 'Map of approximate task areas' });
  await expect(region.getByText('The map needs a connection. The list still works.')).toBeVisible();
  await expect(region.locator('canvas')).toHaveCount(0);
});

// The stubbed style draws no tiles, text or icons; this one asks for each, so the map's worker must fetch
// tiles and glyphs and the sprite must load. A request the policy blocks never reaches the route.
const dot =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const tileHost = 'https://tiles.openfreemap.org';
const fullStyle = {
  version: 8,
  glyphs: `${tileHost}/fonts/{fontstack}/{range}.pbf`,
  sprite: `${tileHost}/sprites/ofm`,
  sources: {
    planet: { type: 'vector', tiles: [`${tileHost}/planet/{z}/{x}/{y}.pbf`], maxzoom: 14 },
    place: {
      type: 'geojson',
      data: {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [123.3054, 9.3068] },
        properties: { name: 'Dumaguete' },
      },
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#EFEDEA' } },
    { id: 'water', type: 'fill', source: 'planet', 'source-layer': 'water' },
    {
      id: 'place',
      type: 'symbol',
      source: 'place',
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'icon-image': 'dot',
      },
    },
  ],
};

test('the full map runs its worker and loads tiles, glyphs and sprites with nothing refused', async ({
  page,
  context,
}) => {
  const fetched: string[] = [];
  await context.route(`${tileHost}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    fetched.push(pathname);
    if (pathname.startsWith('/styles/')) return route.fulfill({ json: fullStyle });
    if (pathname.endsWith('.pbf')) {
      return route.fulfill({ contentType: 'application/x-protobuf', body: Buffer.alloc(0) });
    }
    if (pathname.endsWith('.json')) {
      return route.fulfill({ json: { dot: { width: 1, height: 1, x: 0, y: 0, pixelRatio: 1 } } });
    }
    return route.fulfill({ contentType: 'image/png', body: Buffer.from(dot, 'base64') });
  });
  await page.goto('/?view=map');
  await expect(page.getByRole('region', { name: 'Map of approximate task areas' })).toBeVisible();
  for (const [kind, pattern] of Object.entries({
    tiles: /^\/planet\/\d+\/\d+\/\d+\.pbf$/,
    glyphs: /^\/fonts\/.+\.pbf$/,
    'sprite index': /^\/sprites\/ofm(@2x)?\.json$/,
    'sprite image': /^\/sprites\/ofm(@2x)?\.png$/,
  })) {
    await expect
      .poll(() => fetched.some((path) => pattern.test(path)), { message: kind, timeout: 20_000 })
      .toBe(true);
  }
  expect(page.workers().map((worker) => new URL(worker.url()).pathname)).toContainEqual(
    expect.stringMatching(/^\/assets\/maplibre-gl-worker-[\w-]+\.mjs$/),
  );
});
