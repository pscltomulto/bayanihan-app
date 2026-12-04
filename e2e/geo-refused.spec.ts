import { toStep2 } from './support/post';
import { expect, test } from './support/test';

// Only Chromium answers an ungranted geolocation request with a refusal; WebKit would wait for a prompt.
test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'needs a browser that refuses ungranted geolocation',
);

test('with location blocked in the browser, Near me points to a barangay instead', async ({
  page,
  context,
}) => {
  await context.clearPermissions();
  await page.goto('/');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await sheet.getByRole('radio', { name: 'Near me' }).click();
  await expect(
    sheet.getByText(
      'Location is blocked. Turn it on in your browser settings, or pick a barangay.',
    ),
  ).toBeVisible();
  await expect(sheet.getByRole('radio', { name: 'All Dumaguete' })).toBeChecked();

  await sheet.getByRole('radio', { name: 'Pick a barangay' }).click();
  const list = page.getByRole('dialog', { name: 'Pick a barangay' });
  await list.getByRole('button', { name: 'Daro' }).click();
  await expect(list).toHaveCount(0);
  await expect(sheet.getByRole('radio', { name: 'Daro' })).toBeFocused();

  const asked = page.waitForRequest((request) => request.url().includes('barangay=daro'));
  await sheet.getByRole('button', { name: 'Show tasks' }).click();
  await asked;
  await expect(page).toHaveURL(/\?barangay=daro$/);
  await expect(page.getByRole('button', { name: 'Area: Daro' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused();
});

test('a real browser refusal shows how to allow it', async ({ page, context }) => {
  await context.clearPermissions();
  await toStep2(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(
    page.getByRole('heading', { name: 'Location is blocked for Bayanihan' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Save and finish later' }).click();
  await expect(page.getByText('Saved on this phone. Tap + to continue.')).toBeVisible();
});
