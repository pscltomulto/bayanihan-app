import { expect, test, type Page } from '@playwright/test';
import {
  approveLatestCheck,
  createCompleteUser,
  rejectLatestCheck,
  resetRateLimits,
  stampDormantReview,
  stampReverify,
} from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest, submitIdCheck } from '../support/api/sign-in';
import { jpeg, signInThroughUi } from '../support/api/ui';

test.beforeAll(() => resetRateLimits());

// Signs in by request (a second code for the number would wait out the 60 s resend limit) and hands
// the session cookie to the browser.
async function tier1WithCheck(page: Page, number: string) {
  createCompleteUser(number);
  await page.goto('/welcome');
  const photo = await jpeg(page);
  const { api, csrf } = await signInByRequest(number);
  const sent = await submitIdCheck(api, csrf, photo);
  expect(sent.status(), await sent.text()).toBe(201);
  await page.context().addCookies((await api.storageState()).cookies);
  await api.dispose();
}

function card(page: Page, name: string) {
  return page.getByRole('region', { name });
}

test('a new account sees Finish your profile', async ({ page }) => {
  await signInThroughUi(page, phone(7, 1));
  await page.goto('/me');
  await expect(card(page, 'Finish your profile')).toContainText('1 of 5 done');
  await expect(page.getByText('Tier 0 · Phone verified')).toBeVisible();
});

test('a tier 1 account is offered the ID check', async ({ page }) => {
  createCompleteUser(phone(7, 2));
  await signInThroughUi(page, phone(7, 2));
  await page.goto('/me');
  await expect(card(page, 'Next: verify your ID')).toBeVisible();
  await expect(page.getByText('Standing 100 · Good')).toBeVisible();
});

test('after a real submit the check waits for review, with when it was sent', async ({ page }) => {
  await tier1WithCheck(page, phone(7, 3));
  await page.goto('/me');
  await expect(card(page, 'ID check')).toContainText('Waiting for review');
  await expect(card(page, 'ID check')).toContainText(/Sent \d{1,2} \w{3}, \d{1,2}:\d{2} (AM|PM)\./);
});

test('a real rejection shows its reason', async ({ page }) => {
  await tier1WithCheck(page, phone(7, 4));
  rejectLatestCheck(phone(7, 4), 'blurry');
  await page.goto('/me');
  await expect(card(page, 'ID check')).toContainText('Not approved');
  await expect(card(page, 'ID check')).toContainText('The photos were not clear enough to read.');
});

test('a real approval makes tier 2; the 90-day stamps change the card', async ({ page }) => {
  await tier1WithCheck(page, phone(7, 5));
  approveLatestCheck(phone(7, 5));
  await page.goto('/me');
  await expect(page.getByText('Tier 2 · ID verified')).toBeVisible();
  await expect(card(page, 'ID check')).toContainText('Approved');

  stampReverify(phone(7, 5));
  await page.reload();
  const welcomeBack = page.getByRole('dialog', { name: /^Welcome back, / });
  await expect(welcomeBack).toBeVisible();
  await welcomeBack.getByRole('button', { name: 'Later' }).click();
  await expect(card(page, 'Verify your ID again')).toContainText('Needed');
  await page.reload();
  await expect(card(page, 'Verify your ID again')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  stampDormantReview(phone(7, 5));
  await page.reload();
  await page
    .getByRole('dialog', { name: 'Your account is being reviewed' })
    .getByRole('button', { name: 'OK' })
    .click();
  await expect(card(page, 'Account review')).toContainText('In progress');
  await page.reload();
  await expect(card(page, 'Account review')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
