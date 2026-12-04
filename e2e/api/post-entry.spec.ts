import { expect, test } from '@playwright/test';
import {
  createCompleteUser,
  resetRateLimits,
  stampDormantReview,
  stampReverify,
  suspendUser,
} from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';

test.beforeAll(() => resetRateLimits());

const blocked = [
  ['suspended', 1, (local: string) => suspendUser(local, 'Spam.'), 'Your account is suspended'],
  ['dormant_review', 3, stampDormantReview, 'Your account is being reviewed'],
] as const;

for (const [reason, index, stamp, title] of blocked) {
  test(`a real ${reason} account opening + sees its screen, not the form`, async ({
    context,
    page,
  }) => {
    const local = phone(15, index);
    createCompleteUser(local);
    const session = await signInByRequest(local);
    stamp(local);
    await context.addCookies((await session.api.storageState()).cookies);
    await page.goto('/post');
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Step 1 of 3 · What' })).toHaveCount(0);
    await session.api.dispose();
  });
}

// Re-verification blocks only ID-verified (tier 2) accounts; a stamped tier-1 account still posts.
test('a real tier-1 account stamped for re-verification still gets the form', async ({
  context,
  page,
}) => {
  const local = phone(15, 4);
  createCompleteUser(local);
  stampReverify(local);
  const session = await signInByRequest(local);
  await context.addCookies((await session.api.storageState()).cookies);
  await page.goto('/post');
  await expect(page.getByRole('heading', { level: 2, name: 'Step 1 of 3 · What' })).toBeVisible();
  await session.api.dispose();
});

test('a real 401 while writing keeps the draft for the next sign-in', async ({ context, page }) => {
  const local = phone(15, 5);
  createCompleteUser(local);
  const first = await signInByRequest(local);
  await context.addCookies((await first.api.storageState()).cookies);
  await page.goto('/post');
  await page.getByRole('textbox', { name: 'Title' }).fill('Kept through a sign-out');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const revoked = await first.api.post('auth/tokens/revoke-all', {
    headers: { 'X-CSRF-TOKEN': first.csrf },
  });
  expect(revoked.status()).toBe(204);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
  );
  await expect(page).toHaveURL(/\/sign-in\?expired=1$/);
  await first.api.dispose();

  const kept = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('bayanihan', 1);
        open.onsuccess = () => {
          const req = open.result.transaction('drafts').objectStore('drafts').count();
          req.onsuccess = () => resolve(req.result);
        };
      }),
  );
  expect(kept).toBe(1);
});
