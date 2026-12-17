import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { pageAs } from '../support/api/ui';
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
