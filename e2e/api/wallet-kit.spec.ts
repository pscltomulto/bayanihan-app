import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { createCompleteUser } from '../support/api/artisan';
import { apiEnv } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet } from '../support/api/tasks';
import {
  backdateCompletion,
  disputesFor,
  openDispute,
  ratingsFor,
  reportsBy,
  resolveDispute,
  respondDispute,
} from '../support/api/trust';
import {
  addPayoutAccount,
  ageCashIns,
  autoRefundCashOut,
  cashInStatus,
  cashOutCountByKey,
  cashOutsFor,
  expireCashIn,
  freezeCashOuts,
  ledgerGroupsOf,
  ledgerProblems,
  makeIdVerified,
  walletBuckets,
} from '../support/api/wallet';

const elsewhere = { ...apiEnv, DB_DATABASE: 'bayanihan' };
const someTask = '01JBF6Q2M8R4T6V8X0Z2B4D6F8';

async function poll<T>(read: () => Promise<T> | T, done: (value: T) => boolean, ms = 25_000) {
  const until = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    value = await read();
  }
  return value;
}

async function cashOutStatusOf(api: APIRequestContext, ulid: string) {
  const response = await api.get(`wallet/cash-outs/${ulid}`);
  return ((await response.json()) as { data: { status: string } }).data.status;
}

test('the I7 fixture helpers refuse a database that is not an _e2e one', () => {
  const local = phone(40, 0);
  expect(() => addPayoutAccount(local, '09171234567', {}, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => cashOutsFor(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => cashOutCountByKey('k', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => cashInStatus(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => expireCashIn(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => freezeCashOuts(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => walletBuckets(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => ledgerGroupsOf(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => makeIdVerified(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => autoRefundCashOut(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => openDispute(someTask, local, 'not_done', 'x', 0, elsewhere)).toThrow(/_e2e/);
  expect(() => respondDispute(someTask, local, 'x', 0, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => resolveDispute(someTask, 'split', 1, 'n', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => disputesFor(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => ratingsFor(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => backdateCompletion(someTask, 15, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => reportsBy(local, elsewhere)).toThrow(/must end in _e2e/);
});

test('a cash-in paid on the fake checkout page is credited only once its webhook arrives', async ({
  page,
}) => {
  const carla = phone(40, 1);
  createCompleteUser(carla);
  const { api, csrf } = await signInByRequest(carla);
  const created = await api.post('wallet/cash-ins', {
    headers: { 'X-CSRF-TOKEN': csrf, 'Idempotency-Key': randomUUID() },
    data: { points: 500, channel: 'gcash' },
  });
  expect(created.status(), await created.text()).toBe(201);
  const cashIn = ((await created.json()) as { data: { ulid: string; checkout_url: string } }).data;
  expect(walletBuckets(carla).available).toBe(0);
  expect(cashInStatus(cashIn.ulid)).toBe('pending');

  await page.goto(cashIn.checkout_url);
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page.getByText('Sent: pay.')).toBeVisible();

  expect(
    await poll(
      () => cashInStatus(cashIn.ulid),
      (s) => s === 'paid',
    ),
  ).toBe('paid');
  expect(walletBuckets(carla).available).toBe(500);
  const groups = ledgerGroupsOf(carla);
  expect(groups.map((group) => [group.types, group.sum])).toEqual([[['cash_in'], 500]]);
  for (const group of groups) expect(group.rest, group.group).toBe(0);
  expect(ledgerProblems()).toEqual([]);
});

test('a payout to …4567 is paid by its webhook, and one to …2222 fails and is refunded', async () => {
  // Two sign-ins, two payouts sent 5 s after their request, and the worker in between.
  test.setTimeout(90_000);
  const ben = phone(40, 2);
  const dan = phone(40, 3);
  for (const local of [ben, dan]) {
    createCompleteUser(local);
    makeIdVerified(local);
    fundWallet(local, 1000);
    ageCashIns(local);
  }
  const good = addPayoutAccount(ben, '09171234567', { usableNow: true });
  const bad = addPayoutAccount(dan, '09179992222', { usableNow: true });

  const send = async (local: string, account: string) => {
    const { api, csrf } = await signInByRequest(local);
    const response = await api.post('wallet/cash-outs', {
      headers: { 'X-CSRF-TOKEN': csrf, 'Idempotency-Key': randomUUID() },
      data: { points: 400, payout_account: account },
    });
    expect(response.status(), await response.text()).toBe(201);
    return { api, ulid: ((await response.json()) as { data: { ulid: string } }).data.ulid };
  };

  const paid = await send(ben, good);
  const failed = await send(dan, bad);
  expect(
    await poll(
      () => cashOutStatusOf(paid.api, paid.ulid),
      (s) => s === 'paid',
    ),
  ).toBe('paid');
  expect(
    await poll(
      () => cashOutStatusOf(failed.api, failed.ulid),
      (s) => s === 'failed',
    ),
  ).toBe('failed');
  expect(walletBuckets(ben)).toEqual({ available: 600, locked: 0, pending_cash_out: 0 });
  expect(walletBuckets(dan)).toEqual({ available: 600, locked: 0, pending_cash_out: 400 });

  expect(autoRefundCashOut(failed.ulid)).toBe(true);
  expect(await cashOutStatusOf(failed.api, failed.ulid)).toBe('refunded');
  expect(walletBuckets(dan)).toEqual({ available: 1000, locked: 0, pending_cash_out: 0 });
  for (const local of [ben, dan]) {
    for (const group of ledgerGroupsOf(local)) expect(group.rest, group.group).toBe(0);
  }
  expect(ledgerProblems()).toEqual([]);
});
