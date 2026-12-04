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
