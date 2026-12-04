import { feed, myTask } from './fixtures/tasks';
import { expect, test } from './support/test';

const isMapChunk = (url: string) => /\/assets\/map-[\w-]+\.js$/.test(url);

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
