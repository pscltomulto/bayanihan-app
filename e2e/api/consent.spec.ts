import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { codeSince, logMark } from '../support/api/otp';
import { phone } from '../support/api/phones';

test.beforeAll(() => resetRateLimits());

async function signIn(page: Page, number: string) {
  // The warm-up the Welcome tap used to give: the app is loaded and showing English before sign-in.
  await page.goto('/welcome');
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
  await page.goto('/sign-in');
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(number);
  const mark = logMark();
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  await page.getByRole('textbox', { name: 'Code' }).fill(codeSince(mark));
}

async function meStatus(page: Page) {
  return page.evaluate(
    async (url) => (await fetch(`${url}/api/v1/me`, { credentials: 'include' })).status,
    apiUrl,
  );
}

test('a new account must accept first; Not now signs it out for real', async ({ page }) => {
  await signIn(page, phone(4, 1));
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Before you start' })).toBeVisible();
  const signOut = page.waitForResponse(
    (response) =>
      response.url().endsWith('/auth/token') && response.request().method() === 'DELETE',
  );
  await page.getByRole('button', { name: 'Not now, sign out' }).click();
  expect((await signOut).status()).toBe(204);
  await expect(page).toHaveURL(/\/welcome$/);
  expect(await meStatus(page)).toBe(401);
});

test('accepting records the consent and opens the first run with the real missing fields', async ({
  page,
}) => {
  await signIn(page, phone(4, 2));
  await expect(page).toHaveURL(/\/start$/);
  const accepted = page.waitForResponse((response) => response.url().endsWith('/me/consents'));
  await page.getByRole('button', { name: 'I agree and continue' }).click();
  expect((await accepted).status()).toBe(200);
  await expect(page).toHaveURL(/\/first-run$/);
  const list = page.getByRole('list', { name: 'Your profile' });
  await expect(list.getByRole('listitem')).toHaveText([
    'Phone verified, done',
    'Your name, to do',
    'Profile photo, to do',
    'Barangay, to do',
    'Short bio, to do',
  ]);

  await page.getByRole('link', { name: 'Look around first' }).click();
  await expect(page).toHaveURL(/\/$/);
  const card = page.getByRole('region', { name: 'Finish your profile' });
  await expect(card).toContainText('To post and apply · 1 of 5 done');

  await page.reload();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeVisible();
});

test('an account that has accepted never sees Before you start', async ({ page }) => {
  createCompleteUser(phone(4, 3));
  await signIn(page, phone(4, 3));
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/start');
  await expect(page).toHaveURL(/\/$/);
});
