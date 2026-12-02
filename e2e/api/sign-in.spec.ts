import { expect, test } from '@playwright/test';
import { resetRateLimits } from '../support/api/artisan';
import { codesSince, logMark } from '../support/api/otp';
import { phone } from '../support/api/phones';

test.beforeAll(() => resetRateLimits());

function field(page: import('@playwright/test').Page) {
  return page.getByRole('textbox', { name: 'Mobile number' });
}

test('a number the API refuses shows its real 422 on the field', async ({ page }) => {
  await page.goto('/sign-in');
  await field(page).fill('8175550123');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText('Enter a Philippine mobile number, e.g. 09171234567.')).toBeVisible();
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page)).toBeFocused();
});

test('a valid number opens the code screen; asking again within a minute is refused with a countdown', async ({
  page,
}) => {
  const number = phone(2, 1);
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Continue with phone number' }).click();
  await field(page).fill(number);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  await expect(page.getByText('Sent to 0900 000 0201.')).toBeVisible();

  await page.getByRole('link', { name: 'Change the number' }).click();
  await expect(field(page)).toHaveValue('900 000 0201');
  await page.getByRole('button', { name: 'Send code' }).click();
  const notice = page.locator('[data-countdown]');
  await expect(notice).toContainText('Too many codes for this number. You can ask again in 0:');
  await expect(page.getByRole('button', { name: 'Send code' })).toBeDisabled();
  const first = await notice.innerText();
  await expect.poll(() => notice.innerText(), { timeout: 3000 }).not.toBe(first);
});

test('offline, nothing is sent', async ({ page, context }) => {
  await page.goto('/sign-in');
  await field(page).fill(phone(2, 2));
  const mark = logMark();
  let requests = 0;
  page.on('request', (request) => {
    if (request.url().includes('/auth/otp/request')) requests++;
  });
  await context.setOffline(true);
  await expect(page.getByRole('button', { name: 'Send code' })).toBeDisabled();
  await field(page).press('Enter');
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Send code' })).toBeEnabled();
  expect(requests).toBe(0);
  expect(codesSince(mark)).toEqual([]);
});

test('a server error (simulated: the API cannot be made to fail) offers Try again', async ({
  page,
}) => {
  await page.goto('/sign-in');
  await page.route('**/api/v1/auth/otp/request', (route) =>
    route.fulfill({ status: 503, body: 'Service Unavailable' }),
  );
  await field(page).fill(phone(2, 3));
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('alert')).toContainText('We could not send the code.');
  await page.unroute('**/api/v1/auth/otp/request');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
});
