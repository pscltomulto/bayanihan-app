import { expect, test } from '@playwright/test';
import { resetRateLimits } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { jpeg, signInThroughUi } from '../support/api/ui';

test.beforeAll(() => resetRateLimits());

test('a new account finishes its profile through the screens, reaches tier 1 and saves 5 skills', async ({
  page,
}) => {
  await signInThroughUi(page, phone(6, 1));
  await page.goto('/profile');

  await page.getByRole('button', { name: 'Add photo' }).click();
  await page
    .getByRole('dialog', { name: 'Profile photo' })
    .getByLabel('Choose from gallery')
    .setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await jpeg(page) });
  await expect(page.getByRole('progressbar', { name: '2 of 5 done' })).toBeVisible();

  await page.getByRole('button', { name: /Barangay/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Your barangay' });
  await expect(sheet.getByRole('searchbox')).toHaveAttribute('placeholder', 'Search 30 barangays');
  await sheet.getByRole('searchbox').fill('CANDAU');
  await sheet.getByRole('button', { name: 'Candau-ay' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('progressbar', { name: '3 of 5 done' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Your name' }).fill('Lea Mendoza');
  await page
    .getByRole('textbox', { name: 'Short bio' })
    .fill('Laundry and errands, free on weekends.');
  await page.getByRole('button', { name: 'Save profile' }).click();

  await expect(page).toHaveURL(/\/profile\/done$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'You can now post and apply' }),
  ).toBeVisible();
  const me = await page.evaluate(
    async (url) =>
      (await (await fetch(`${url}/api/v1/me`, { credentials: 'include' })).json()) as {
        data: { tier: number; missing: string[] };
      },
    apiUrl,
  );
  expect(me.data).toMatchObject({ tier: 1, missing: [] });

  const chips = page.getByRole('list', { name: 'What can you help with?' }).getByRole('button');
  await expect(chips).toHaveCount(9);
  for (let i = 0; i < 5; i++) await chips.nth(i).click();
  await expect(chips.nth(5)).toBeDisabled();
  await expect(page.getByText('5 chosen. Unselect one to pick another.')).toBeVisible();
  const saved = page.waitForResponse((response) => response.url().endsWith('/me/skills'));
  await page.getByRole('button', { name: 'Save and start browsing' }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  expect(((await response.json()) as { data: unknown[] }).data).toHaveLength(5);
  await expect(page).toHaveURL(/\/$/);
});
