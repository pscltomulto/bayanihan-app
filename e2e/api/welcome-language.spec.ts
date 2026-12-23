import { expect, test } from '@playwright/test';
import { resetRateLimits } from '../support/api/artisan';
import { languageOf } from '../support/api/me';
import { phone } from '../support/api/phones';
import { codeSince, logMark } from '../support/api/otp';

test.beforeAll(() => resetRateLimits());

// The API starts a new account in Filipino, but the account takes the language Welcome was shown in,
// tapped or not (D25 in design/i8-plan.html).
test('a new account that never touched the Welcome toggle keeps the English it was shown', async ({
  page,
}) => {
  const ana = phone(55, 1);
  await page.goto('/welcome');
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
  await page.goto('/sign-in');
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(ana);
  const mark = logMark();
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  await page.getByRole('textbox', { name: 'Code' }).fill(codeSince(mark));
  // The Terms come first, before anything is saved to the account, and already in English.
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Before you start' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'I agree and continue' }).click();
  await expect(page).toHaveURL(/\/first-run$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.poll(() => languageOf(ana), { timeout: 15_000 }).toBe('en');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => localStorage.getItem('bayanihan.language.unsynced'))).toBeNull();
});
