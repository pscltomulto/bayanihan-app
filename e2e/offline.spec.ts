import { expect, test, type Page } from './support/test';

async function openControlled(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test('the first visit is controlled by the service worker without a reload', async ({ page }) => {
  let loads = 0;
  page.on('load', () => loads++);
  await openControlled(page);
  expect(loads).toBe(1);
});

test('offline, a reload opens the shell', async ({ page, context }) => {
  await openControlled(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});

test('offline, a deep link opens its screen from the precached shell', async ({
  page,
  context,
}) => {
  await openControlled(page);
  await context.setOffline(true);
  await page.goto('/wallet');
  await expect(page.getByRole('heading', { level: 1, name: 'Wallet' })).toBeVisible();
});

for (const path of [
  '/api/v1/me',
  '/sanctum/csrf-cookie',
  '/broadcasting/auth',
  '/licenses/x.txt',
]) {
  test(`offline, ${path} is not answered with the shell`, async ({ page, context }) => {
    await openControlled(page);
    await context.setOffline(true);
    await expect(page.goto(path)).rejects.toThrow();
  });
}

test('offline, an app address whose query ends in a file name still opens the shell', async ({
  page,
  context,
}) => {
  await openControlled(page);
  await context.setOffline(true);
  await page.goto('/?next=/a.b');
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeVisible();
});

test('the only cache is the precache, holding same-origin shell files', async ({ page }) => {
  await openControlled(page);
  const caches = await page.evaluate(async () => {
    const names = await window.caches.keys();
    const urls: string[] = [];
    for (const name of names) {
      const cache = await window.caches.open(name);
      urls.push(...(await cache.keys()).map((request) => request.url));
    }
    return { names, urls };
  });
  expect(caches.names).toHaveLength(1);
  expect(caches.names[0]).toMatch(/^workbox-precache-v2-/);
  expect(caches.urls.length).toBeGreaterThan(0);
  for (const url of caches.urls) {
    const { origin, pathname } = new URL(url);
    expect(origin).toBe(new URL(page.url()).origin);
    expect(pathname).not.toMatch(/^\/api\//);
  }
});

test('opened cold while offline, the banner is there on first paint', async ({ page, context }) => {
  await openControlled(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'You are offline.' })).toBeVisible();
});

test.describe('in Filipino', () => {
  test.use({ signedIn: false });

  test('offline, a reload in Filipino opens Welcome in Filipino from the precache', async ({
    page,
    context,
  }) => {
    await page.goto('/welcome');
    await page.evaluate(() => localStorage.setItem('bayanihan.language', 'fil'));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Tulong-tulong sa Dumaguete' }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
  });
});
