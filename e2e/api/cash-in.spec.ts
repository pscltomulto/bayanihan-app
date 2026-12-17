import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { pageAs } from '../support/api/ui';
import { setTier } from '../support/api/work';
import {
  cashInCountByKey,
  cashInsFor,
  expireCashIn,
  ledgerGroupsOf,
  ledgerProblems,
  walletBuckets,
} from '../support/api/wallet';

// Add points against the real API and its fake GCash page (block 42).
test.describe.configure({ mode: 'serial' });

const ana = phone(42, 0);
const ben = phone(42, 1);
const carla = phone(42, 2);

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben, carla]) createCompleteUser(local);
});

test('paid on the fake GCash page: credited by the webhook, then a toast and the new balance on Wallet', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { page, context } = await pageAs(browser, ana);
  const keys: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/wallet/cash-ins')) {
      keys.push(request.headers()['idempotency-key'] ?? '');
    }
  });
  await page.goto('/wallet/add');
  await page.getByRole('button', { name: '250' }).click();
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Continue to GCash · ₱250' }).click();
  const checkout = await popup;
  await expect(checkout).toHaveURL(/\/fake-gateway\/checkout\//);
  await expect(page).toHaveURL(/\/wallet$/);
  await expect(page.getByText('Adding 250 pts · waiting for GCash')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Available' })).toContainText('0 pts');

  await checkout.getByRole('button', { name: 'Pay' }).click();
  await expect(checkout.getByText('Sent: pay.')).toBeVisible();
  await expect(page.getByText('250 pts added')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('region', { name: 'Available' })).toContainText('250 pts');
  await expect(page.getByText(/waiting for GCash/)).toHaveCount(0);

  expect(keys).toHaveLength(1);
  expect(cashInCountByKey(keys[0]!)).toBe(1);
  expect(walletBuckets(ana).available).toBe(250);
  expect(ledgerGroupsOf(ana).map((group) => group.rest)).toEqual([0]);
  expect(ledgerProblems()).toEqual([]);
});

test('cancelled on the fake page: nothing credited, a card on Wallet that can be dismissed', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { page, context } = await pageAs(browser, ben);
  await page.goto('/wallet/add');
  const popup = context.waitForEvent('page');
  await page.getByRole('radio', { name: 'Maya' }).check();
  await page.getByRole('button', { name: 'Continue to Maya · ₱500' }).click();
  const checkout = await popup;
  await checkout.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('You cancelled adding 500 pts')).toBeVisible({ timeout: 20_000 });
  expect(walletBuckets(ben).available).toBe(0);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByText('You cancelled adding 500 pts')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Available' })).toBeVisible();
  await expect(page.getByText('You cancelled adding 500 pts')).toHaveCount(0);
});

test('the payment page closes unpaid: the card says so and offers to start again', async ({
  browser,
}) => {
  const { page, context } = await pageAs(browser, carla);
  await page.goto('/wallet/add');
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Continue to GCash · ₱500' }).click();
  await (await popup).close();
  await expect(page.getByText('Adding 500 pts · waiting for GCash')).toBeVisible();
  expireCashIn(cashInsFor(carla)[0]!.ulid);
  await page.reload();
  await expect(page.getByText('The payment page for 500 pts closed')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start again' })).toHaveAttribute(
    'href',
    '/wallet/add',
  );
  expect(walletBuckets(carla).available).toBe(0);
});

test('an aborted answer, a reload and Check again leave one cash-in for the key', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const erin = phone(42, 3);
  createCompleteUser(erin);
  const { page, context } = await pageAs(browser, erin);
  const keys: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/wallet/cash-ins')) {
      keys.push(request.headers()['idempotency-key'] ?? '');
    }
  });
  await page.route('**/api/v1/wallet/cash-ins', async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await page.goto('/wallet/add');
  await page.getByRole('button', { name: 'Continue to GCash · ₱500' }).click();
  await expect(page.getByRole('alert')).toContainText('We couldn’t hear back from Bayanihan.');
  await page.unroute('**/api/v1/wallet/cash-ins');
  await page.reload();
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Check again' }).click();
  await popup;
  await expect(page.getByText('Adding 500 pts · waiting for GCash')).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect(cashInCountByKey(keys[0]!)).toBe(1);
  expect(cashInsFor(erin)).toHaveLength(1);
});

test('three open payments: the wallet closes adding, and a fourth is the real LIMIT_REACHED', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const fay = phone(42, 4);
  createCompleteUser(fay);
  const { page, session } = await pageAs(browser, fay);
  const create = () =>
    session.api.post('wallet/cash-ins', {
      headers: { 'X-CSRF-TOKEN': session.csrf, 'Idempotency-Key': randomUUID() },
      data: { points: 100, channel: 'gcash' },
    });
  for (let i = 0; i < 3; i += 1) {
    const created = await create();
    expect(created.status(), await created.text()).toBe(201);
  }
  const fourth = await create();
  expect(fourth.status()).toBe(409);
  expect(((await fourth.json()) as { errors: { limit?: string } }).errors.limit).toBe(
    'max_pending_cash_ins',
  );
  await page.goto('/wallet/add');
  await expect(
    page.getByRole('heading', { name: 'You can’t add more points right now' }),
  ).toBeVisible();
  expect(cashInsFor(fay)).toHaveLength(3);
});

test('a profile that is not finished meets the real TIER_TOO_LOW', async ({ browser }) => {
  const gil = phone(42, 5);
  createCompleteUser(gil);
  setTier(gil, 0);
  const { page, session } = await pageAs(browser, gil);
  await page.goto('/wallet/add');
  await expect(page.getByRole('heading', { name: 'Finish your profile first' })).toBeVisible();
  const refused = await session.api.post('wallet/cash-ins', {
    headers: { 'X-CSRF-TOKEN': session.csrf, 'Idempotency-Key': randomUUID() },
    data: { points: 100, channel: 'gcash' },
  });
  expect(refused.status()).toBe(403);
  expect(((await refused.json()) as { code: string }).code).toBe('TIER_TOO_LOW');
});
