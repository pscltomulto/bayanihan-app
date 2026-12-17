import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { fundWallet } from '../support/api/tasks';
import { pageAs } from '../support/api/ui';
import {
  addPayoutAccount,
  ageCashIns,
  autoRefundCashOut,
  cashOutCountByKey,
  cashOutStatus,
  cashOutsFor,
  ledgerGroupsOf,
  ledgerProblems,
  makeIdVerified,
  walletBuckets,
} from '../support/api/wallet';

// Cash out against the real API and the fake payout provider (block 44).
test.describe.configure({ mode: 'serial' });

const ana = phone(44, 0);
const ben = phone(44, 1);
const carla = phone(44, 2);
const dan = phone(44, 3);

test.beforeAll(() => {
  for (const local of [ana, ben, carla, dan]) {
    createCompleteUser(local);
    makeIdVerified(local);
    fundWallet(local, 1265);
    ageCashIns(local);
  }
});

test.beforeEach(() => resetRateLimits());

test('an aborted answer, a reload and Check again make one cash-out, paid to …4567, every ledger group zero', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  addPayoutAccount(ana, '09171234567', { usableNow: true });
  const { page } = await pageAs(browser, ana);
  const keys: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/wallet/cash-outs')) {
      keys.push(request.headers()['idempotency-key'] ?? '');
    }
  });
  // The request reaches the API and is stored there; only its answer is lost on the way back.
  await page.route('**/api/v1/wallet/cash-outs', async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await page.goto('/wallet/cash-out');
  await expect(page.getByText('GCash receives')).toBeVisible();
  await page.getByRole('button', { name: 'Review cash-out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cash out 1,000 pts' }).click();
  await expect(page.getByRole('alert')).toContainText('We couldn’t hear back.');
  expect(cashOutsFor(ana)).toHaveLength(1);

  await page.unroute('**/api/v1/wallet/cash-outs');
  await page.reload();
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page).toHaveURL(/\/wallet\/cash-outs\/[0-9A-Za-z]{26}$/);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect(cashOutCountByKey(keys[0]!)).toBe(1);

  await expect
    .poll(() => cashOutStatus(cashOutsFor(ana)[0]!.ulid), { timeout: 30_000 })
    .toBe('paid');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Cash-out' })).toContainText('Paid');
  await expect(
    page.getByText(/^Paid \w{3} \d{1,2} \w{3}, .+ · ₱985 to GCash •••• 4567$/),
  ).toBeVisible();
  expect(walletBuckets(ana)).toEqual({ available: 265, locked: 0, pending_cash_out: 0 });
  for (const group of ledgerGroupsOf(ana)) expect(group.rest, group.group).toBe(0);
  expect(ledgerProblems()).toEqual([]);
});

test('to …2222 it fails, then comes back to Available, refunded', async ({ browser }) => {
  test.setTimeout(90_000);
  addPayoutAccount(ben, '09179992222', { usableNow: true });
  const { page } = await pageAs(browser, ben);
  await page.goto('/wallet/cash-out');
  await page.getByRole('button', { name: 'Review cash-out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cash out 1,000 pts' }).click();
  await expect(page).toHaveURL(/\/wallet\/cash-outs\//);
  const ulid = cashOutsFor(ben)[0]!.ulid;
  await expect.poll(() => cashOutStatus(ulid), { timeout: 30_000 }).toBe('failed');
  await page.reload();
  await expect(page.getByText('GCash didn’t accept it')).toBeVisible();
  await expect(page.getByText('Your 1,000 pts are safe, still in Cashing out.')).toBeVisible();
  expect(walletBuckets(ben).pending_cash_out).toBe(1000);

  expect(autoRefundCashOut(ulid)).toBe(true);
  await page.reload();
  await expect(page.getByText('Returned from GCash •••• 2222')).toBeVisible();
  await expect(
    page.getByText('All 1,000 pts, fee included. You can cash out again today.'),
  ).toBeVisible();
  expect(walletBuckets(ben)).toEqual({ available: 1265, locked: 0, pending_cash_out: 0 });
  for (const group of ledgerGroupsOf(ben)) expect(group.rest, group.group).toBe(0);
  expect(ledgerProblems()).toEqual([]);
});

test('to …1111 the provider never answers, so it stays Processing', async ({ browser }) => {
  test.setTimeout(60_000);
  addPayoutAccount(carla, '09171111111', { usableNow: true });
  const { page } = await pageAs(browser, carla);
  await page.goto('/wallet/cash-out');
  await page.getByRole('button', { name: 'Review cash-out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cash out 1,000 pts' }).click();
  await expect(page).toHaveURL(/\/wallet\/cash-outs\//);
  const ulid = cashOutsFor(carla)[0]!.ulid;
  await expect.poll(() => cashOutStatus(ulid), { timeout: 30_000 }).toBe('processing');
  await page.waitForTimeout(8_000);
  expect(cashOutStatus(ulid)).toBe('processing');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Cash-out' })).toContainText('Processing');
  await expect(page.getByText('Sending to GCash')).toBeVisible();
});

test('the real 409s: not enough points, a number still cooling down, and a second cash-out today', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const fresh = addPayoutAccount(dan, '09175550000');
  const { page, session } = await pageAs(browser, dan);
  const post = (body: object) =>
    session.api.post('wallet/cash-outs', {
      headers: { 'X-CSRF-TOKEN': session.csrf, 'Idempotency-Key': randomUUID() },
      data: body,
    });

  const cooling = await post({ points: 500, payout_account: fresh });
  expect(cooling.status()).toBe(409);
  expect(((await cooling.json()) as { code: string }).code).toBe('PAYOUT_ACCOUNT_COOLING_DOWN');

  const ready = addPayoutAccount(dan, '09175554567', { usableNow: true });
  const short = await post({ points: 5000, payout_account: ready });
  expect(short.status()).toBe(409);
  expect(((await short.json()) as { code: string }).code).toBe('INSUFFICIENT_POINTS');

  await page.goto('/wallet/cash-out');
  await page.getByRole('button', { name: 'Change' }).click();
  const picker = page.getByRole('dialog', { name: 'Send to' });
  await expect(picker.getByRole('button', { name: /•••• 0000/ })).toBeDisabled();
  await picker.getByRole('button', { name: /•••• 4567/ }).click();
  await page.getByRole('button', { name: 'Review cash-out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cash out 1,000 pts' }).click();
  await expect(page).toHaveURL(/\/wallet\/cash-outs\//);

  const again = await post({ points: 100, payout_account: ready });
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { code: string; errors: { limit?: string } }).errors.limit).toBe(
    'cash_outs_per_day',
  );
  await page.goto('/wallet/cash-out');
  await expect(page.getByRole('heading', { name: 'You cashed out today' })).toBeVisible();
  expect(cashOutsFor(dan)).toHaveLength(1);
});
