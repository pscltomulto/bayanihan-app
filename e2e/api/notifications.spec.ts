import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl, appUrl } from '../support/api/env';
import { notificationsFor, warnUser } from '../support/api/me';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { signInThroughUi } from '../support/api/ui';
import { pick, seedApplication } from '../support/api/work';

test.beforeAll(() => resetRateLimits());

test('done when: a real pick lights the bell within 60 s; opening the notice reads it on the API', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const ana = phone(52, 1);
  const ben = phone(52, 2);
  createCompleteUser(ana);
  createCompleteUser(ben);
  fundWallet(ana, 1000);
  const task = seedOpenTask(ana, { title: 'Linis ng bakuran sa Calindagan', at: 'calindagan' });
  const application = seedApplication(task, ben);
  await signInThroughUi(page, ben);
  // A sign-in to an existing account sends its own new_sign_in notice: read it so the count starts at 0.
  await expect.poll(() => notificationsFor(ben, 'new_sign_in').length, { timeout: 30_000 }).toBe(1);
  await page.goto('/notifications');
  await page.getByRole('button', { name: /New sign-in/ }).click();
  await page.getByRole('button', { name: 'It was me' }).click();
  await expect.poll(() => notificationsFor(ben, 'new_sign_in')[0]?.read).toBe(true);
  await page.goto('/');
  const bell = page.getByRole('link', { name: /^Notifications(, \d+ unread)?$/ });
  await expect(bell).toHaveAccessibleName('Notifications');

  pick(application);
  await expect(bell).toHaveAccessibleName('Notifications, 1 unread', { timeout: 60_000 });
  await expect(bell).toContainText('1');

  await bell.click();
  const notice = page.getByRole('link', { name: /You got the task/ });
  await expect(notice).toContainText('Unread.');
  await expect(notice).toContainText('You were picked for "Linis ng bakuran sa Calindagan".');
  await notice.click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  await expect.poll(() => notificationsFor(ben, 'accepted')[0]?.read).toBe(true);
  await page.goBack();
  await page.goBack();
  await expect(bell).toHaveAccessibleName('Notifications');
});

test('a staff warning opens in full from the Bayanihan team', async ({ page }) => {
  const ben = phone(52, 3);
  createCompleteUser(ben);
  await signInThroughUi(page, ben);
  warnUser(ben, 'Please keep chat about the task.');
  await expect.poll(() => notificationsFor(ben, 'account_warning').length).toBe(1);
  await page.goto('/notifications');
  await page.getByRole('button', { name: /A warning from Bayanihan/ }).click();
  const sheet = page.getByRole('dialog', { name: 'A warning from Bayanihan' });
  await expect(sheet).toContainText('Bayanihan team');
  await expect(sheet).toContainText('Please keep chat about the task.');
  await sheet.getByRole('button', { name: 'OK' }).click();
  await expect(sheet).toBeHidden();
});

test('new sign-in: Sign out everywhere ends this session and the other phone’s for real', async ({
  page,
}) => {
  const ben = phone(52, 4);
  createCompleteUser(ben);
  const other = await signInByRequest(ben);
  // A second code for the same number within 60 s is refused; the limit lives in the cache.
  resetRateLimits();
  await signInThroughUi(page, ben);
  await expect
    .poll(() => notificationsFor(ben, 'new_sign_in').length, { timeout: 30_000 })
    .toBeGreaterThan(0);
  await page.goto('/notifications');
  await page
    .getByRole('button', { name: /New sign-in/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out everywhere' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Sign out everywhere?' });
  const answer = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/tokens/revoke-all'));
  await confirm.getByRole('button', { name: 'Sign out everywhere' }).click();
  expect((await answer).status()).toBe(204);
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByText('You were signed out on every phone')).toBeVisible();

  const mine = await page.request.get(`${apiUrl}/api/v1/me`, {
    headers: { Accept: 'application/json', Origin: appUrl, Referer: `${appUrl}/` },
  });
  expect(mine.status()).toBe(401);
  expect((await other.api.get('me')).status()).toBe(401);
  await other.api.dispose();
});
