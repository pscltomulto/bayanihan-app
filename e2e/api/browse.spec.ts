import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { centers, fundWallet, seedOpenTask } from '../support/api/tasks';
import { setGeolocation } from '../support/geo';

test.describe.configure({ mode: 'serial' });

const posterA = phone(11, 1);
const posterB = phone(11, 2);
const viewer = phone(11, 3);

// Seeded oldest first; every title carries "Brw" so the checks ignore tasks other specs posted.
const seeded = [
  {
    by: posterA,
    title: 'Brw laundry in Daro, two loads',
    category: 'laundry',
    points: 200,
    at: 'daro',
  },
  {
    by: posterA,
    title: 'Brw fix a faucet in Piapi',
    category: 'plumbing',
    points: 600,
    at: 'piapi',
  },
  { by: posterB, title: 'Brw wash a sedan in Daro', category: 'car_wash', points: 300, at: 'daro' },
  {
    by: posterB,
    title: 'Brw fold clothes in Calindagan',
    category: 'laundry',
    points: 700,
    at: 'calindagan',
  },
  {
    by: posterB,
    title: 'Brw errand to Bantayan market',
    category: 'errands_delivery',
    points: 250,
    at: 'bantayan',
  },
] as const;

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [posterA, posterB, viewer]) createCompleteUser(local);
  fundWallet(posterA, 2000);
  fundWallet(posterB, 2000);
  for (const task of seeded) {
    seedOpenTask(task.by, {
      title: task.title,
      category: task.category,
      points: task.points,
      at: task.at,
    });
  }
});

// One code per number a minute, so the viewer signs in once and every test reuses that session.
let session: Awaited<ReturnType<typeof signInByRequest>>;

test.beforeAll(async () => {
  session = await signInByRequest(viewer);
});

test.afterAll(async () => {
  await session.api.dispose();
});

async function signedIn(context: BrowserContext) {
  await context.addCookies((await session.api.storageState()).cookies);
}

async function ours(page: Page) {
  const titles = await page
    .getByRole('region', { name: 'Open tasks' })
    .getByRole('article')
    .getByRole('heading')
    .allTextContents();
  return titles.filter((title) => title.startsWith('Brw '));
}

test('first open lists the real seeded tasks newest first, with no location asked', async ({
  context,
  page,
}) => {
  await signedIn(context);
  const asks: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(`${apiUrl}/api/v1/tasks?`)) asks.push(request.url());
  });
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Open tasks' }).getByRole('article').first(),
  ).toBeVisible();
  expect(await ours(page)).toEqual(seeded.map((task) => task.title).reverse());
  expect(new URL(asks[0]!).searchParams.get('sort')).toBe('newest');
  expect(new URL(asks[0]!).searchParams.has('lat')).toBe(false);
});

test('Near me with a Daro position sorts by the real distance within 3 km', async ({
  context,
  page,
}) => {
  await signedIn(context);
  await setGeolocation(context, {
    latitude: centers.daro.lat,
    longitude: centers.daro.lng,
    accuracy: 20,
  });
  const answered = page.waitForResponse(
    (response) => response.url().includes('/api/v1/tasks?') && response.url().includes('lat='),
  );
  await page.goto('/?area=near');
  const body = (await (await answered).json()) as {
    data: { title: string; distance_km: number }[];
  };
  const mine = body.data.filter((task) => task.title.startsWith('Brw '));
  expect(mine.map((task) => task.title)).toEqual(
    expect.arrayContaining(['Brw laundry in Daro, two loads', 'Brw wash a sedan in Daro']),
  );
  const distances = body.data.map((task) => task.distance_km);
  expect(distances).toEqual([...distances].sort((a, b) => a - b));
  expect(Math.max(...distances)).toBeLessThanOrEqual(3);
  expect(mine.map((task) => task.title)).not.toContain('Brw fix a faucet in Piapi');

  const first = page.getByRole('region', { name: 'Open tasks' }).getByRole('article').first();
  await expect(first).toContainText(`· ${body.data[0]!.distance_km.toFixed(1)} km`);
  expect(page.url()).not.toMatch(/lat|lng|9\.27|123\.30/);
});

test('a barangay, a category and a lowest offer return the real subset', async ({
  context,
  page,
}) => {
  await signedIn(context);
  await page.goto('/?barangay=daro');
  await expect
    .poll(() => ours(page))
    .toEqual(['Brw wash a sedan in Daro', 'Brw laundry in Daro, two loads']);

  await page.goto('/?category=laundry&min=500');
  await expect(page.getByRole('button', { name: 'Remove Laundry' })).toBeVisible();
  await expect.poll(() => ours(page)).toEqual(['Brw fold clothes in Calindagan']);
});

test('the next page follows the real cursor to the end of the list', async ({ context, page }) => {
  await signedIn(context);
  // Pages of 2, so the five seeded tasks alone need three real pages and two real cursors.
  await page.route(`${apiUrl}/api/v1/tasks?*`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('per_page', '2');
    return route.continue({ url: url.toString() });
  });
  const cursors: string[] = [];
  page.on('request', (request) => {
    const cursor = new URL(request.url()).searchParams.get('cursor');
    if (request.url().includes('/api/v1/tasks?') && cursor) cursors.push(cursor);
  });
  await page.goto('/');
  const end = page.getByText('That’s every open task in Dumaguete.');
  await expect(async () => {
    await page.mouse.wheel(0, 4000);
    await expect(end).toBeVisible({ timeout: 1000 });
  }).toPass();
  expect(new Set(cursors).size).toBeGreaterThanOrEqual(2);
  expect(await ours(page)).toEqual(seeded.map((task) => task.title).reverse());
});

test('filters with no real match say so and clear', async ({ context, page }) => {
  await signedIn(context);
  await page.goto('/?category=tutoring&min=1000');
  await expect(page.getByRole('heading', { name: 'No tasks match your filters' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole('region', { name: 'Open tasks' }).getByRole('article').first(),
  ).toBeVisible();
});

test('a tampered cursor gets a real 422 and the list quietly starts again from page 1', async ({
  context,
  page,
}) => {
  await signedIn(context);
  let tampered = false;
  await page.route(`${apiUrl}/api/v1/tasks?*`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('per_page', '2');
    const cursor = url.searchParams.get('cursor');
    if (cursor && !tampered) {
      tampered = true;
      url.searchParams.set('cursor', `x${cursor}`);
    }
    return route.continue({ url: url.toString() });
  });
  // Every ask for page 1 is recorded in order, so the one after the refusal can be told apart.
  const asks: { cursor: boolean; status: number }[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/v1/tasks?')) {
      asks.push({ cursor: response.url().includes('cursor='), status: response.status() });
    }
  });
  await page.goto('/');
  const cards = page.getByRole('region', { name: 'Open tasks' }).getByRole('article');
  await expect
    .poll(() => {
      const refused = asks.findIndex((ask) => ask.cursor && ask.status === 422);
      return (
        refused >= 0 && asks.slice(refused + 1).some((ask) => !ask.cursor && ask.status === 200)
      );
    })
    .toBe(true);
  const end = page.getByText('That’s every open task in Dumaguete.');
  await expect(async () => {
    await page.mouse.wheel(0, 4000);
    await expect(end).toBeVisible({ timeout: 1000 });
  }).toPass();
  expect(await ours(page)).toEqual(seeded.map((task) => task.title).reverse());
  await expect(cards.first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tasks didn’t load' })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a real 401 after signing out everywhere asks to sign in again', async ({ context, page }) => {
  await signedIn(context);
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Open tasks' }).getByRole('article').first(),
  ).toBeVisible();
  const revoked = await session.api.post('auth/tokens/revoke-all', {
    headers: { 'X-CSRF-TOKEN': session.csrf },
  });
  expect(revoked.status()).toBe(204);
  await page.goto('/?category=laundry');
  await expect(page).toHaveURL(/\/sign-in\?expired=1$/);
});
