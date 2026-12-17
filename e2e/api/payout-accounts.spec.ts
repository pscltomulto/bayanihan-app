import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { pageAs } from '../support/api/ui';
import { addPayoutAccount, makeIdVerified, payoutAccountsOf } from '../support/api/wallet';

// Payout accounts against the real API (block 43).
test.describe.configure({ mode: 'serial' });

const ben = phone(43, 0);
const ana = phone(43, 1);
const typed = '09171239876';

test.beforeAll(() => {
  for (const local of [ben, ana]) createCompleteUser(local);
  makeIdVerified(ben);
});

test.beforeEach(() => resetRateLimits());

// Everything the page keeps or shows, as text: storage, IndexedDB, Cache Storage and the page itself.
async function everythingKept(page: Page) {
  return page.evaluate(async () => {
    const parts: string[] = [document.documentElement.outerHTML, location.href];
    parts.push(JSON.stringify(Object.entries(localStorage)));
    parts.push(JSON.stringify(Object.entries(sessionStorage)));
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(info.name!);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(new Error(String(open.error)));
      });
      for (const name of Array.from(db.objectStoreNames)) {
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const read = db.transaction(name).objectStore(name).getAll();
          read.onsuccess = () => resolve(read.result as unknown[]);
          read.onerror = () => reject(new Error(String(read.error)));
        });
        parts.push(JSON.stringify(rows));
      }
      db.close();
    }
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      for (const request of await cache.keys()) {
        parts.push(request.url);
        const response = await cache.match(request);
        const type = response?.headers.get('content-type') ?? '';
        if (response && /json|text|javascript|html/.test(type)) parts.push(await response.text());
      }
    }
    return parts.join('\n');
  });
}

test('add, make default and remove for real; the typed number goes only into the one POST body', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const existing = addPayoutAccount(ben, '09171234567', { usableNow: true });
  const { page } = await pageAs(browser, ben);
  const sent: { url: string; body: string | null }[] = [];
  page.on('request', (request) => sent.push({ url: request.url(), body: request.postData() }));

  await page.goto('/wallet/accounts/new');
  await page.getByRole('radio', { name: 'Maya' }).check();
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(typed);
  await page.getByRole('button', { name: 'Add Maya number' }).click();
  await expect(page).toHaveURL(/\/wallet\/accounts$/);
  await expect(page.getByText(/^Maya •••• 9876 added\. Usable from /)).toBeVisible();
  const list = page.getByRole('list', { name: 'Payout accounts' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').nth(1)).toContainText('Usable from');

  const kept = await everythingKept(page);
  for (const shown of [typed, '0917 123 9876', '9171239876']) expect(kept).not.toContain(shown);
  expect(sent.filter((request) => request.url.includes(typed))).toEqual([]);
  const carrying = sent.filter((request) => request.body?.includes(typed));
  expect(carrying.map((request) => new URL(request.url).pathname)).toEqual([
    '/api/v1/wallet/payout-accounts',
  ]);

  await page.getByRole('button', { name: 'More for Maya •••• 9876' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Make default' }).click();
  await expect(page.getByText('Maya •••• 9876 is now your default')).toBeVisible();
  expect(payoutAccountsOf(ben).find((account) => account.is_default)?.channel).toBe('maya');

  await page.getByRole('button', { name: 'More for GCash •••• 4567' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('GCash •••• 4567 removed')).toBeVisible();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  expect(payoutAccountsOf(ben).map((account) => account.ulid)).not.toContain(existing);
});

test('the real 422s: a wrong format and the same number twice', async ({ browser }) => {
  const { page, session } = await pageAs(browser, ben);
  // The phone stops a wrong format before sending, so the API's own format answer is asked directly.
  const format = await session.api.post('wallet/payout-accounts', {
    headers: { 'X-CSRF-TOKEN': session.csrf },
    data: { channel: 'gcash', account_number: '08171234567' },
  });
  expect(format.status()).toBe(422);
  expect(((await format.json()) as { errors: Record<string, string[]> }).errors).toHaveProperty(
    'account_number',
  );

  await page.goto('/wallet/accounts/new');
  const field = page.getByRole('textbox', { name: 'Mobile number' });
  await page.getByRole('radio', { name: 'Maya' }).check();
  await field.fill(typed);
  await page.getByRole('button', { name: 'Add Maya number' }).click();
  await expect(page.getByText('You already added this account.')).toBeVisible();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
});

test('a profile without ID verification meets the real TIER_TOO_LOW', async ({ browser }) => {
  const { page, session } = await pageAs(browser, ana);
  await page.goto('/wallet/accounts/new');
  await expect(page.getByRole('heading', { name: 'Verify your ID first' })).toBeVisible();
  const refused = await session.api.post('wallet/payout-accounts', {
    headers: { 'X-CSRF-TOKEN': session.csrf },
    data: { channel: 'gcash', account_number: '09170000001' },
  });
  expect(refused.status()).toBe(403);
  expect(((await refused.json()) as { code: string }).code).toBe('TIER_TOO_LOW');
});
