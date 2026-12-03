import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, rejectLatestCheck, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest, submitIdCheck } from '../support/api/sign-in';
import { jpeg, signInThroughUi } from '../support/api/ui';

test.beforeAll(() => resetRateLimits());

async function rejectedAs(page: Page, number: string, reason: string) {
  createCompleteUser(number);
  await page.goto('/welcome');
  const photo = await jpeg(page);
  const { api, csrf } = await signInByRequest(number);
  expect((await submitIdCheck(api, csrf, photo)).status()).toBe(201);
  rejectLatestCheck(number, reason);
  await page.context().addCookies((await api.storageState()).cookies);
  await api.dispose();
  await page.goto('/verify/status');
}

const reasons = [
  ['blurry', 'The photos were not clear enough to read.', 'Send new photos'],
  ['name_mismatch', 'The name on the ID does not match your profile.', 'Fix my name'],
  ['expired', 'The ID has expired.', 'Send a different ID'],
  ['other', 'Your ID check could not be approved.', 'Send new photos'],
  ['underage', 'You must be 18 or older to be ID verified.', 'Back to Me'],
] as const;

reasons.forEach(([reason, text, action], index) => {
  test(`a real ${reason} rejection shows its reason and its own way forward`, async ({ page }) => {
    await rejectedAs(page, phone(8, index + 1), reason);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your ID was not approved' }),
    ).toBeVisible();
    await expect(page.getByText(text)).toBeVisible();
    await expect(page.getByRole('link', { name: action })).toBeVisible();
    if (reason === 'underage')
      await expect(page.getByRole('link', { name: /Send/ })).toHaveCount(0);
  });
});

test('a real tier 0 account opening + sees the finish-your-profile screen', async ({ page }) => {
  await signInThroughUi(page, phone(8, 9));
  await page.goto('/post');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Finish your profile to post' }),
  ).toBeVisible();
});
