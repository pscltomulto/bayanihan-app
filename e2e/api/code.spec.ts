import { expect, test, type Page } from '@playwright/test';
import {
  closeAccount,
  createCompleteUser,
  expireLatestCode,
  resetRateLimits,
} from '../support/api/artisan';
import { codeSince, logMark } from '../support/api/otp';
import { phone } from '../support/api/phones';
import { pickEnglishOnWelcome } from '../support/api/ui';

test.beforeAll(() => resetRateLimits());

async function askForCode(page: Page, number: string) {
  await page.goto('/sign-in');
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(number);
  const mark = logMark();
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  return codeSince(mark);
}

function codeField(page: Page) {
  return page.getByRole('textbox', { name: 'Code' });
}

function wrong(code: string) {
  return code === '000000' ? '111111' : '000000';
}

test('the right code signs a new account in and opens Before you start', async ({ page }) => {
  await pickEnglishOnWelcome(page);
  const code = await askForCode(page, phone(3, 1));
  await codeField(page).fill(code);
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Before you start' })).toBeVisible();
});

test('an existing account with a finished profile lands on Browse', async ({ page }) => {
  createCompleteUser(phone(3, 2));
  const code = await askForCode(page, phone(3, 2));
  await codeField(page).fill(code);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeVisible();
});

test('wrong codes count down the real tries left; at none left the field waits for a new code', async ({
  page,
}) => {
  const code = await askForCode(page, phone(3, 3));
  const bad = wrong(code);
  for (const left of [4, 3, 2, 1]) {
    await codeField(page).fill(bad);
    await expect(page.locator('#code-status')).toHaveText(
      `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`,
    );
    await codeField(page).fill('');
  }
  await codeField(page).fill(bad);
  await expect(page.locator('#code-status')).toHaveText('That code is not right. Send a new one.');
  // With no tries left the next check could only be OTP_LOCKED, so the field takes no more entries.
  await expect(codeField(page)).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: 'Send a new code' })).toBeVisible();
});

test('an expired code says so; a new one within a minute is refused with a real 429', async ({
  page,
}) => {
  const code = await askForCode(page, phone(3, 4));
  expireLatestCode(phone(3, 4));
  await codeField(page).fill(code);
  await expect(page.getByText('That code has expired. Send a new one.')).toBeVisible();
  await page.getByRole('button', { name: 'Send a new code' }).click();
  await expect(page.locator('[data-countdown]')).toContainText(
    'Too many codes for this number. You can ask for a new one in 0:',
  );
});

test('an account closed between asking and entering the code cannot sign in', async ({ page }) => {
  createCompleteUser(phone(3, 5));
  const code = await askForCode(page, phone(3, 5));
  closeAccount(phone(3, 5));
  await codeField(page).fill(code);
  await expect(
    page.getByRole('heading', { level: 1, name: 'This account is closed' }),
  ).toBeVisible();
});

test('offline, the code waits; back online it is checked exactly once', async ({
  page,
  context,
}) => {
  const code = await askForCode(page, phone(3, 6));
  let verifies = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/auth/otp/verify')) verifies++;
  });
  await context.setOffline(true);
  await expect(page.getByText('Your code will be checked when you are back online.')).toBeVisible();
  await codeField(page).fill(code);
  await expect(page.getByText('Checking the code…')).toBeVisible();
  expect(verifies).toBe(0);
  await context.setOffline(false);
  await expect(page).toHaveURL(/\/start$/);
  expect(verifies).toBe(1);
});
