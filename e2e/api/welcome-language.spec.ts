import { expect, test } from '@playwright/test';
import { resetRateLimits } from '../support/api/artisan';
import { languageOf } from '../support/api/me';
import { phone } from '../support/api/phones';
import { signInThroughUi } from '../support/api/ui';

test.beforeAll(() => resetRateLimits());

// Decision A2: the API starts a new account in Filipino, but the account takes the language Welcome
// was shown in, tapped or not.
test('a new account that never touched the Welcome toggle keeps the English it was shown', async ({
  page,
}) => {
  const ana = phone(55, 1);
  await page.goto('/welcome');
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
  await signInThroughUi(page, ana);
  await expect(page).toHaveURL(/\/first-run$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.poll(() => languageOf(ana), { timeout: 15_000 }).toBe('en');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => localStorage.getItem('bayanihan.language.unsynced'))).toBeNull();
});
