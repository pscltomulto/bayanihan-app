import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits, suspendUser } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { jpeg, signInThroughUi } from '../support/api/ui';

const poster = phone(13, 1);
const newcomer = phone(13, 2);
const suspended = phone(13, 3);
let ulid: string;

test.beforeAll(() => {
  resetRateLimits();
  createCompleteUser(poster);
  createCompleteUser(suspended);
  fundWallet(poster, 1000);
  ulid = seedOpenTask(poster, {
    title: 'Bar water the plants',
    category: 'gardening',
    points: 300,
  });
  suspendUser(suspended, 'Repeated no-shows on accepted tasks.');
});

test('a new account finishes its profile from the task and comes back to apply', async ({
  page,
}) => {
  await signInThroughUi(page, newcomer);
  await page.goto(`/tasks/${ulid}`);
  const bar = page.getByRole('region', { name: 'Apply' });
  await expect(bar).toContainText('Applying needs a complete profile · 1 of 5 done');
  await bar.getByRole('link', { name: 'Finish your profile to apply' }).click();

  await page.getByRole('button', { name: 'Add photo' }).click();
  await page
    .getByRole('dialog', { name: 'Profile photo' })
    .getByLabel('Choose from gallery')
    .setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await jpeg(page) });
  await expect(page.getByRole('progressbar', { name: '2 of 5 done' })).toBeVisible();
  await page.getByRole('button', { name: /Barangay/ }).click();
  await page
    .getByRole('dialog', { name: 'Your barangay' })
    .getByRole('button', { name: 'Daro' })
    .click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Nina Abella');
  await page.getByRole('textbox', { name: 'Short bio' }).fill('Plants and errands on weekends.');
  await page.getByRole('button', { name: 'Save profile' }).click();

  await expect(page).toHaveURL(/\/profile\/done\?return=/);
  await page.getByRole('button', { name: 'Start browsing' }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${ulid}$`));
  await expect(
    page.getByRole('region', { name: 'Apply' }).getByRole('link', { name: 'I can do this' }),
  ).toBeVisible();
});

test('the poster sees their own task and manages it', async ({ context, page }) => {
  const session = await signInByRequest(poster);
  await context.addCookies((await session.api.storageState()).cookies);
  await page.goto(`/tasks/${ulid}`);
  const bar = page.getByRole('region', { name: 'Apply' });
  await expect(bar).toContainText('This is your task · 0 applied');
  await expect(bar.getByRole('link', { name: 'Manage my task' })).toBeVisible();
  await session.api.dispose();
});

test('a suspended account can look but not apply', async ({ context, page }) => {
  const session = await signInByRequest(suspended);
  await context.addCookies((await session.api.storageState()).cookies);
  await page.goto(`/tasks/${ulid}`);
  const bar = page.getByRole('region', { name: 'Apply' });
  await expect(bar).toContainText('Your account is suspended. You can look, but not apply.');
  await expect(bar.getByRole('button', { name: 'I can do this' })).toBeDisabled();
  await session.api.dispose();
});
