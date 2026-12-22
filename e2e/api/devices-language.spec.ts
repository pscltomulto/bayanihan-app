import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { languageOf, suspend } from '../support/api/me';
import { phone } from '../support/api/phones';
import { signInThroughUi } from '../support/api/ui';

test.beforeEach(() => resetRateLimits());

function storedLanguage(page: Page) {
  return page.evaluate(() => localStorage.getItem('bayanihan.language'));
}

async function chooseInMe(page: Page, label: 'English' | 'Filipino') {
  await page.goto('/me');
  await page.getByRole('button', { name: /^Language/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Language · Wika' });
  await sheet.getByRole('radio', { name: label }).click();
  await sheet.getByRole('button', { name: /^(Save|I-save)$/ }).click();
  await expect(sheet).toBeHidden();
}

test('done when: Sign out everywhere in one browser ends the other’s session for real', async ({
  browser,
}) => {
  const ben = phone(54, 1);
  createCompleteUser(ben);
  const one = await browser.newContext();
  const two = await browser.newContext();
  const first = await one.newPage();
  const second = await two.newPage();
  await signInThroughUi(second, ben);
  // A second code for the same number within 60 s is refused; the limit lives in the cache.
  resetRateLimits();
  await signInThroughUi(first, ben);

  await first.goto('/me/devices');
  await expect(first.getByRole('region', { name: 'This phone' })).toContainText(/Signed in /);
  await first.getByRole('button', { name: 'Sign out everywhere' }).click();
  const confirm = first.getByRole('alertdialog', { name: 'Sign out everywhere?' });
  const answer = first.waitForResponse((r) => r.url().endsWith('/api/v1/auth/tokens/revoke-all'));
  await confirm.getByRole('button', { name: 'Sign out everywhere' }).click();
  expect((await answer).status()).toBe(204);
  await expect(first).toHaveURL(/\/welcome$/);
  await expect(first.getByText('You were signed out on every phone')).toBeVisible();

  await second.goto('/me');
  await expect(second).toHaveURL(/\/sign-in\?expired=1$/);
  await expect(second.getByText('You were signed out. Sign in again to continue.')).toBeVisible();
  await one.close();
  await two.close();
});

test('done when: a language set in Me in one browser applies in another after sign-in', async ({
  browser,
}) => {
  const ana = phone(54, 2);
  createCompleteUser(ana);
  const one = await browser.newContext();
  const first = await one.newPage();
  await signInThroughUi(first, ana);
  const patch = first.waitForResponse(
    (r) => r.url().endsWith('/api/v1/me') && r.request().method() === 'PATCH',
  );
  await chooseInMe(first, 'Filipino');
  expect((await patch).status()).toBe(200);
  expect(languageOf(ana)).toBe('fil');
  expect(await storedLanguage(first)).toBe('fil');
  await expect(first.locator('html')).toHaveAttribute('lang', 'fil');

  resetRateLimits();
  const two = await browser.newContext();
  const second = await two.newPage();
  await second.goto('/welcome');
  expect(await storedLanguage(second)).toBeNull();
  await signInThroughUi(second, ana, { pick: false });
  await expect.poll(() => storedLanguage(second)).toBe('fil');
  await expect(second.locator('html')).toHaveAttribute('lang', 'fil');
  expect(languageOf(ana)).toBe('fil');
  await one.close();
  await two.close();
});

test('suspended: the language holds on this phone only and the account keeps its own', async ({
  page,
}) => {
  const carla = phone(54, 3);
  createCompleteUser(carla);
  await signInThroughUi(page, carla);
  suspend(carla, 'Repeated no-shows after being picked.');
  const patch = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/me') && r.request().method() === 'PATCH',
  );
  await chooseInMe(page, 'Filipino');
  expect((await patch).status()).toBe(403);
  expect(await storedLanguage(page)).toBe('fil');
  expect(languageOf(carla)).toBe('en');
  await page.reload();
  await expect.poll(() => storedLanguage(page)).toBe('fil');
});
