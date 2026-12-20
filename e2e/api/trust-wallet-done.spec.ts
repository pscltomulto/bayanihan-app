import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { fundWallet, ledgerForTask } from '../support/api/tasks';
import { ratingsFor, seedProofSubmitted } from '../support/api/trust';
import { pageAs } from '../support/api/ui';
import {
  addPayoutAccount,
  cashInCountByKey,
  cashInsFor,
  cashOutCountByKey,
  cashOutStatus,
  cashOutsFor,
  ledgerGroupsOf,
  ledgerProblems,
  makeIdVerified,
  payoutAccountsOf,
  walletBuckets,
} from '../support/api/wallet';

// I7 done when (build plan): confirm → rate → cash out, one cash-out per key (block 49).
test.describe.configure({ mode: 'serial' });

const ana = phone(49, 0);
const ben = phone(49, 1);
const carla = phone(49, 2);

test.beforeAll(() => {
  for (const local of [ana, ben, carla]) createCompleteUser(local);
  makeIdVerified(ben);
  fundWallet(ana, 400);
  addPayoutAccount(ben, '09171234567', { usableNow: true });
});

test.beforeEach(() => resetRateLimits());

function report(label: string, value: unknown) {
  console.log(`[artisan] ${label}: ${JSON.stringify(value)}`);
}

test('done when: confirm and rate both ways, then one cash-out per key after a lost answer and a reload', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const task = seedProofSubmitted(ana, ben, {
    title: 'Linis ng bakuran sa Calindagan',
    points: 400,
  });

  const poster = await pageAs(browser, ana);
  await poster.page.goto(`/tasks/${task}`);
  await poster.page.getByRole('button', { name: /^Confirm and pay / }).click();
  const confirm = poster.page.getByRole('alertdialog');
  await expect(confirm).toContainText(/receives380 pts · ₱380/);
  await expect(confirm).toContainText('Fee (5%, min ₱10)20 pts');
  await confirm.getByRole('button', { name: 'Confirm and pay' }).click();
  const paid = poster.page.getByRole('dialog', { name: /^\S+ is paid$/ });
  await expect(paid).toContainText(/380 pts went to \S+\. The 20 pts fee went to Bayanihan\./);
  await paid.getByRole('radio', { name: '4 of 5: Good' }).click();
  const sheet = poster.page.getByRole('dialog', { name: /^Rate / });
  await sheet.getByRole('textbox', { name: 'Comment' }).fill('Maayos at mabilis. Salamat!');
  await sheet.getByRole('button', { name: 'Send rating' }).click();
  const posterCard = poster.page.getByRole('region', { name: /^How was working with / });
  await expect(posterCard).toContainText(/Your rating for \S+Hidden/);
  await expect(posterCard).toContainText(
    /sees it after rating you, or on \d{1,2} \w{3}, \d{1,2}:\d\d (AM|PM), whichever comes first\./,
  );

  const worker = await pageAs(browser, ben);
  await worker.page.goto(`/tasks/${task}`);
  await worker.page.getByRole('button', { name: /^Rate / }).click();
  const workerSheet = worker.page.getByRole('dialog', { name: /^Rate / });
  await workerSheet.getByRole('radio', { name: '5 of 5: Great' }).click();
  await workerSheet.getByRole('button', { name: 'Send rating' }).click();
  const workerCard = worker.page.getByRole('region', { name: /^How was working with / });
  await expect(workerCard).toContainText(/You rated \S+Visible/);
  await expect(workerCard).toContainText(/\S+ rated youVisible/);
  await poster.page.reload();
  await expect(posterCard).toContainText(/You rated \S+Visible/);
  await expect(posterCard).toContainText(/\S+ rated youVisible/);
  const ratings = ratingsFor(task);
  report('ratings', ratings);
  expect(ratings).toEqual([
    { from: 'poster', stars: 4, visible: true },
    { from: 'worker', stars: 5, visible: true },
  ]);

  const keys: string[] = [];
  worker.page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/wallet/cash-outs')) {
      keys.push(request.headers()['idempotency-key'] ?? '');
    }
  });
  await worker.page.goto('/wallet');
  await expect(worker.page.getByRole('region', { name: 'Available' })).toContainText('380 pts');
  const paidRow = worker.page.getByRole('listitem').filter({ hasText: 'Paid for a task' });
  await expect(paidRow).toHaveCount(1);
  await expect(paidRow).toContainText('Linis ng bakuran sa Calindagan');
  await expect(paidRow).toContainText('+380 pts');
  const wallet = (await (await worker.session.api.get('wallet')).json()) as {
    data: { cash_out: { fee: number } };
  };
  const fee = wallet.data.cash_out.fee;
  await worker.page.route('**/api/v1/wallet/cash-outs', async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await worker.page.goto('/wallet/cash-out');
  await worker.page.getByRole('button', { name: 'All 380' }).click();
  await expect(worker.page.getByText(`₱${380 - fee}`).first()).toBeVisible();
  await worker.page.getByRole('button', { name: 'Review cash-out' }).click();
  await worker.page.getByRole('dialog').getByRole('button', { name: 'Cash out 380 pts' }).click();
  await expect(worker.page.getByRole('alert')).toContainText('We couldn’t hear back.');
  await expect(worker.page.getByRole('button', { name: 'Check again' })).toBeVisible();
  await worker.page.waitForTimeout(3000);
  expect(keys).toHaveLength(1);

  await worker.page.unroute('**/api/v1/wallet/cash-outs');
  await worker.page.reload();
  await worker.page.getByRole('button', { name: 'Check again' }).click();
  await expect(worker.page).toHaveURL(/\/wallet\/cash-outs\/[0-9A-Za-z]{26}$/);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  report('cash-outs for the key', cashOutCountByKey(keys[0]!));
  expect(cashOutCountByKey(keys[0]!)).toBe(1);

  const [cashOut] = cashOutsFor(ben);
  await expect.poll(() => cashOutStatus(cashOut!.ulid), { timeout: 30_000 }).toBe('paid');
  await worker.page.reload();
  await expect(worker.page.getByRole('region', { name: 'Cash-out' })).toContainText('Paid');

  const account = payoutAccountsOf(ben)[0]!.ulid;
  const send = (points: number) =>
    worker.session.api.post('wallet/cash-outs', {
      headers: { 'X-CSRF-TOKEN': worker.session.csrf, 'Idempotency-Key': keys[0]! },
      data: { points, payout_account: account },
    });
  const same = await send(380);
  expect(same.status()).toBeLessThan(300);
  expect(((await same.json()) as { data: { ulid: string } }).data.ulid).toBe(cashOut!.ulid);
  const other = await send(200);
  expect(other.status()).toBe(409);
  expect(((await other.json()) as { code: string }).code).toBe('IDEMPOTENCY_CONFLICT');
  expect(cashOutCountByKey(keys[0]!)).toBe(1);

  const taskGroups = ledgerForTask(task);
  const benGroups = ledgerGroupsOf(ben);
  const buckets = walletBuckets(ben);
  const problems = ledgerProblems();
  report(
    'task ledger groups',
    taskGroups.map((group) => ({ types: group.types, sum: group.sum })),
  );
  report(
    'Ben ledger groups',
    benGroups.map((group) => ({ types: group.types, rest: group.rest })),
  );
  report('Ben wallet', buckets);
  report('ledger auditor', problems);
  for (const group of taskGroups) expect(group.sum, group.group).toBe(0);
  for (const group of benGroups) expect(group.rest, group.group).toBe(0);
  expect(buckets).toEqual({ available: 0, locked: 0, pending_cash_out: 0 });
  expect(problems).toEqual([]);
});

test('done when: Carla’s 500 pts arrive only with the provider’s signed message', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { page, context } = await pageAs(browser, carla);
  const keys: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/wallet/cash-ins')) {
      keys.push(request.headers()['idempotency-key'] ?? '');
    }
  });
  await page.goto('/wallet/add');
  await page.getByRole('button', { name: '500', exact: true }).click();
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Continue to GCash · ₱500' }).click();
  const checkout = await popup;
  await expect(checkout).toHaveURL(/\/fake-gateway\/checkout\//);
  // Back on the app before paying: nothing is credited from the return trip.
  await page.bringToFront();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Available' })).toContainText('0 pts');
  expect(walletBuckets(carla).available).toBe(0);
  const [pending] = cashInsFor(carla);
  report('cash-in before the message', pending);
  expect(pending!.status).not.toBe('paid');

  await checkout.getByRole('button', { name: 'Pay' }).click();
  await expect(checkout.getByText('Sent: pay.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Available' })).toContainText('500 pts', {
    timeout: 20_000,
  });
  expect(keys).toHaveLength(1);
  expect(cashInCountByKey(keys[0]!)).toBe(1);
  const buckets = walletBuckets(carla);
  report('Carla wallet', buckets);
  expect(buckets.available).toBe(500);
  expect(ledgerGroupsOf(carla).map((group) => group.rest)).toEqual([0]);
  expect(ledgerProblems()).toEqual([]);
});
