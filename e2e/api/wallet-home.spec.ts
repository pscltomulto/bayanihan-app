import { expect, test, type Page } from '@playwright/test';
import {
  createCompleteUser,
  resetRateLimits,
  stampReverify,
  suspendUser,
} from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { cancelTask, fundWallet, seedOpenTask } from '../support/api/tasks';
import { seedProofSubmitted } from '../support/api/trust';
import { pageAs } from '../support/api/ui';
import { confirmTask, setTier } from '../support/api/work';
import {
  addPayoutAccount,
  ageCashIns,
  autoRefundCashOut,
  cashOutsFor,
  makeIdVerified,
} from '../support/api/wallet';
import { randomUUID } from 'node:crypto';

// Real wallet rows and gate cards from the real API (block 41).
const ana = phone(41, 0);
const ben = phone(41, 1);
const dan = phone(41, 2);

async function kinds(page: Page) {
  const list = page.getByRole('list', { name: 'History' });
  await expect(list.getByRole('listitem').first()).toBeVisible();
  return list.getByRole('listitem').locator('.font-semibold').allTextContents();
}

type Session = Awaited<ReturnType<typeof pageAs>>['session'];

async function cashOutByRequest({ api, csrf }: Session, account: string, points: number) {
  const response = await api.post('wallet/cash-outs', {
    headers: { 'X-CSRF-TOKEN': csrf, 'Idempotency-Key': randomUUID() },
    data: { points, payout_account: account },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { data: { ulid: string } }).data.ulid;
}

test.describe.configure({ mode: 'serial' });

// Each test signs the same phones in again, past the OTP send limit.
test.beforeEach(() => resetRateLimits());

test.beforeAll(() => {
  for (const local of [ana, ben, dan]) createCompleteUser(local);
  fundWallet(ana, 1000);
  ageCashIns(ana);
  makeIdVerified(ben);
  makeIdVerified(dan);
});

test('real history rows for adding, holding, settling, refunding and being paid, each filter on the phone', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const done = seedProofSubmitted(ana, ben);
  confirmTask(done, ana);
  cancelTask(seedOpenTask(ana, { title: 'Water the plants while I’m away', points: 250 }));

  const { page } = await pageAs(browser, ana);
  await page.goto('/wallet/history');
  expect(await kinds(page)).toEqual([
    'Points back from a task',
    'Held for your task',
    'Task settled',
    'Held for your task',
    'Points added',
  ]);
  await page.getByRole('button', { name: 'Added' }).click();
  expect(await kinds(page)).toEqual(['Points added']);
  await page.getByRole('button', { name: 'Cash-outs' }).click();
  await expect(page.getByRole('heading', { name: 'No cash-outs yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Tasks' }).click();
  expect(await kinds(page)).toHaveLength(4);

  const benPage = (await pageAs(browser, ben)).page;
  await benPage.goto('/wallet');
  await expect(benPage.getByRole('region', { name: 'Available' })).toContainText('380 pts');
  const paid = benPage.getByRole('link', { name: /Paid for a task/ });
  await expect(paid).toContainText('+380 pts');
  await paid.click();
  await expect(benPage).toHaveURL(new RegExp(`/tasks/${done}$`));
});

test('real cash-out rows: requested, paid and refunded, opening their status', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  fundWallet(dan, 500);
  ageCashIns(dan);
  const good = addPayoutAccount(ben, '09171234567', { usableNow: true });
  const bad = addPayoutAccount(dan, '09179992222', { usableNow: true });
  const benPhone = await pageAs(browser, ben);
  const danPhone = await pageAs(browser, dan);
  await cashOutByRequest(benPhone.session, good, 380);
  const refunded = await cashOutByRequest(danPhone.session, bad, 200);
  await expect.poll(() => cashOutsFor(ben)[0]?.status, { timeout: 25_000 }).toBe('paid');
  await expect.poll(() => cashOutsFor(dan)[0]?.status, { timeout: 25_000 }).toBe('failed');
  expect(autoRefundCashOut(refunded)).toBe(true);

  const { page } = benPhone;
  await page.goto('/wallet/history');
  expect(await kinds(page)).toEqual(['Cash-out paid', 'Cash-out requested', 'Paid for a task']);
  const danPage = danPhone.page;
  await danPage.goto('/wallet/history');
  await danPage.getByRole('button', { name: 'Cash-outs' }).click();
  expect(await kinds(danPage)).toEqual(['Cash-out refunded', 'Cash-out requested']);
});

test('each gate card the API can be put in: tier, no account, once a day, re-verify, suspended', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const card = async (local: string, heading: string) => {
    resetRateLimits();
    const { page, context } = await pageAs(browser, local);
    await page.goto('/wallet');
    // A re-verify account is first met by the welcome-back screen; Later leads on to the wallet.
    const later = page.getByRole('button', { name: 'Later' });
    await expect(later.or(page.getByRole('region', { name: 'Available' }))).toBeVisible();
    if (await later.isVisible()) {
      await later.click();
      await page.goto('/wallet');
    }
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await context.close();
  };
  await card(ana, 'Verify your ID to cash out');
  const erin = phone(41, 3);
  createCompleteUser(erin);
  makeIdVerified(erin);
  await card(erin, 'Add a GCash or Maya number');
  await card(ben, 'You cashed out today');
  setTier(erin, 2);
  stampReverify(erin);
  await card(erin, 'Verify your ID again');
  suspendUser(dan, 'e2e: reported for scam');
  await card(dan, 'Your account is suspended');
});
