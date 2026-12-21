import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl, appUrl } from '../support/api/env';
import { seedTier2WithIdConsent, suspend } from '../support/api/me';
import { phone } from '../support/api/phones';
import { fundWallet } from '../support/api/tasks';
import { signInThroughUi } from '../support/api/ui';
import { userUlid } from '../support/api/work';

test.beforeAll(() => resetRateLimits());

// What the phone still holds: storage keys and IndexedDB keys, never their values.
async function keptKeys(page: Page) {
  return page.evaluate(async () => {
    const stores: string[] = [];
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(info.name!);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(new Error(String(open.error)));
      });
      for (const name of Array.from(db.objectStoreNames)) {
        const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
          const read = db.transaction(name).objectStore(name).getAllKeys();
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => reject(new Error(String(read.error)));
        });
        stores.push(...keys.map((key) => `${info.name}/${name}/${JSON.stringify(key)}`));
      }
      db.close();
    }
    return {
      local: Object.keys(localStorage).sort(),
      session: Object.keys(sessionStorage),
      stores,
    };
  });
}

test('Ben, ID verified, sees his hub: tier, standing, rating rows and his real points', async ({
  page,
}) => {
  const ben = phone(51, 1);
  createCompleteUser(ben);
  seedTier2WithIdConsent(ben);
  fundWallet(ben, 1265);
  await signInThroughUi(page, ben);
  await page.goto('/me');
  await expect(page.getByText('Tier 2 · ID verified')).toBeVisible();
  await expect(page.getByText('Standing 100 · Good')).toBeVisible();
  const app = page.getByRole('region', { name: 'App' });
  await expect(app.getByRole('link', { name: /Wallet/ })).toContainText('1,265 pts');
  await expect(app.getByRole('link', { name: /Notifications/ })).toContainText('Coming soon');
  await expect(page.getByRole('region', { name: 'Account' }).getByRole('listitem')).toHaveText([
    'Signed-in devices',
    'Help and safety',
    'Terms and privacy',
    'Sign out',
  ]);
  await expect(page.getByRole('button', { name: 'Close my account' })).toBeVisible();
});

test('a suspended account sees the reason from our team on Me', async ({ page }) => {
  const ben = phone(51, 2);
  createCompleteUser(ben);
  await signInThroughUi(page, ben);
  suspend(ben, 'Repeated no-shows after being picked.');
  await page.goto('/me');
  const card = page.getByRole('region', { name: 'Account suspended' });
  await expect(card).toContainText('Reason from our team: “Repeated no-shows after being picked.”');
  await expect(card).toContainText('Editing your profile is paused.');
});

test('sign out: a real DELETE, nothing personal left but the account’s own money keys, and signing in again works', async ({
  page,
}) => {
  const ana = phone(51, 3);
  createCompleteUser(ana);
  await signInThroughUi(page, ana);
  await page.goto('/me');
  await page.getByRole('button', { name: 'Sign out' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Sign out of this phone?' });
  await expect(dialog).toContainText('Your points, tasks and chats stay.');
  const answer = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/auth/token') && response.request().method() === 'DELETE',
  );
  await dialog.getByRole('button', { name: 'Sign out' }).click();
  expect((await answer).status()).toBe(204);
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByText('You’re signed out')).toBeVisible();

  // The browser's own cookies, sent as the app sends them, are no longer a session.
  const me = await page.request.get(`${apiUrl}/api/v1/me`, {
    headers: { Accept: 'application/json', Origin: appUrl, Referer: `${appUrl}/` },
  });
  expect(me.status()).toBe(401);

  const kept = await keptKeys(page);
  const own = userUlid(ana);
  // React Router keeps scroll offsets per history entry in sessionStorage: no account data.
  expect(kept.session.filter((key) => key !== 'react-router-scroll-positions')).toEqual([]);
  expect(
    kept.local.filter(
      (key) =>
        !['bayanihan.device', 'bayanihan.language', 'bayanihan.install.notNowAt'].includes(key) &&
        !key.startsWith(`bayanihan.sheet.${own}.`),
    ),
  ).toEqual([]);
  expect(kept.stores.filter((key) => !key.includes(`money:${own}:`))).toEqual([]);

  // A second code for the same number within 60 s is refused; the limit lives in the cache.
  resetRateLimits();
  await signInThroughUi(page, ana);
  await page.goto('/me');
  await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
  await expect(page.getByText('Tier 1 · Profile complete')).toBeVisible();
});
