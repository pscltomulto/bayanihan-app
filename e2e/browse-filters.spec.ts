import { expect, test } from './support/test';

test('the filter sheet keeps focus inside, and Escape returns it to the filter button', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Open tasks' }).getByRole('article').first(),
  ).toBeVisible();
  const button = page.getByRole('button', { name: 'Filters', exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('radio', { name: 'Laundry' })).toBeVisible();

  for (let step = 0; step < 14; step += 1) {
    await page.keyboard.press('Tab');
    expect(await sheet.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeFocused();
});

test('with location blocked in the browser, Near me points to a barangay instead', async ({
  page,
  context,
  browserName,
}) => {
  // Only Chromium answers an ungranted geolocation request with a refusal; WebKit would wait for a prompt.
  test.skip(browserName !== 'chromium', 'needs a browser that refuses ungranted geolocation');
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
