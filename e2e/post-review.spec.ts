import type { Route } from '@playwright/test';
import { myTask } from './fixtures/tasks';
import { setGeolocation } from './support/geo';
import { expect, test, type Page } from './support/test';

const day = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

async function toReview(page: Page) {
  await page.goto('/post');
  await page.getByRole('radio', { name: 'Repairs' }).click();
  await page.getByRole('textbox', { name: /Title/ }).fill('Clean the roof gutter');
  await page
    .getByRole('textbox', { name: /Description/ })
    .fill('One-storey house, about 12 m of gutter along the front.');
  await page.getByRole('button', { name: 'Next: where' }).click();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await page.getByRole('button', { name: 'Next: when and points' }).click();
  await page.getByLabel('Date').fill(day());
  await page.getByLabel('Time').fill('17:00');
  await page.getByRole('textbox', { name: 'Your offer' }).fill('400');
  await expect(page.getByRole('list', { name: 'What the offer pays' })).toContainText('20 pts');
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByRole('heading', { name: 'Check your task' })).toBeVisible();
}

function onPost(page: Page, answer: (route: Route, n: number) => Promise<void>) {
  const keys: (string | undefined)[] = [];
  return page
    .route(/\/api\/v1\/tasks$/, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      keys.push(route.request().headers()['idempotency-key']);
      await answer(route, keys.length);
    })
    .then(() => keys);
}

const cors = (route: Route) => ({
  'Access-Control-Allow-Origin': route.request().headers()['origin'] ?? '*',
  'Access-Control-Allow-Credentials': 'true',
});

test.beforeEach(async ({ context }) => {
  await setGeolocation(context, { latitude: 9.3068, longitude: 123.3054, accuracy: 40 });
});

test('a post with no answer: still posting at 10 s, unconfirmed at 30 s, then Try again with the same key', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const keys = await onPost(page, async (route, n) => {
    if (n === 1) {
      await new Promise((resolve) => setTimeout(resolve, 40_000));
      return route.abort('timedout').catch(() => undefined);
    }
    return route.fulfill({ status: 200, json: { data: myTask }, headers: cors(route) });
  });
  await toReview(page);
  const button = page.getByRole('button', { name: 'Post task · hold 400 pts' });
  await button.click();
  await expect(page.getByRole('button', { name: 'Posting…' })).toBeFocused();
  await expect(page.getByText(/Still posting\./)).toBeVisible({ timeout: 12_000 });
  await expect(page.getByText(/We couldn’t confirm your post\./)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole('button', { name: 'Edit what' })).toBeDisabled();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Your task is live' })).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
});

test('a server error may have gone through, edits stay locked, and Try again keeps the key', async ({
  page,
}) => {
  const keys = await onPost(page, async (route, n) => {
    if (n === 1) {
      return route.fulfill({
        status: 500,
        json: { message: 'Server Error', code: 'SERVER_ERROR', errors: {} },
        headers: cors(route),
      });
    }
    return route.fulfill({ status: 201, json: { data: myTask }, headers: cors(route) });
  });
  await toReview(page);
  await page.getByRole('button', { name: 'Post task · hold 400 pts' }).click();
  await expect(page.getByRole('alert')).toContainText('It may have gone through.');
  await expect(page.getByRole('button', { name: 'Edit what' })).toBeDisabled();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Your task is live' })).toBeVisible();
  expect(keys[1]).toBe(keys[0]);
});

test('offline, Post sends nothing', async ({ page, context }) => {
  const keys = await onPost(page, (route) => route.abort());
  await toReview(page);
  await context.setOffline(true);
  await expect(page.getByText('Posting needs a connection.')).toBeVisible();
  await page.getByRole('button', { name: 'Post task · hold 400 pts' }).click();
  await page.waitForTimeout(300);
  expect(keys).toEqual([]);
  await context.setOffline(false);
});
