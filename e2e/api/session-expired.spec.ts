import { expect, test } from '@playwright/test';
import { resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';

test.beforeAll(() => resetRateLimits());

test('signed out everywhere elsewhere, the next request opens Session expired', async ({
  context,
  page,
}) => {
  const number = phone(1, 1);
  const first = await signInByRequest(number);
  await context.addCookies((await first.api.storageState()).cookies);

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

  // A second code for the number would wait out the API's 60-second resend limit, so "Sign out
  // everywhere" is sent from the request client that started this session, as another tab would.
  const revoked = await first.api.post('auth/tokens/revoke-all', {
    headers: { 'X-CSRF-TOKEN': first.csrf },
  });
  expect(revoked.status()).toBe(204);

  // Coming back to the app refetches the profile, which the API now refuses with a real 401.
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
  );

  await expect(page).toHaveURL(/\/sign-in\?expired=1$/);
  await expect(page.getByRole('status').filter({ hasText: 'You were signed out.' })).toHaveText(
    'You were signed out. Sign in again to continue.',
  );
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);

  await first.api.dispose();
});
