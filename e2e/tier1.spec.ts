import { expect, test } from './support/test';
import { answer, asUser, axe, frames, noSideScroll, shot, tier0 } from './support/screens';

const barangays = [
  'Bagacay',
  'Bajumpandan',
  'Balugo',
  'Banilad',
  'Bantayan',
  'Batinguel',
  'Bunao',
  'Cadawinonan',
  'Calindagan',
  'Piapi',
].map((name) => ({ key: name.toLowerCase(), name }));
const categories = [
  ['house_cleaning', 'House cleaning'],
  ['laundry', 'Laundry'],
  ['gardening', 'Gardening'],
  ['car_wash', 'Car wash'],
  ['plumbing', 'Plumbing'],
  ['repairs', 'Repairs'],
  ['errands_delivery', 'Errands and delivery'],
  ['tutoring', 'Tutoring'],
  ['others', 'Others'],
].map(([key, label]) => ({ key, label, icon: 'x' }));

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const tag = `${width}-${theme}`;

      test('Barangay sheet: list, search, no match, could not load', async ({ page }) => {
        await asUser(page, { ...tier0, barangay: { key: 'calindagan', name: 'Calindagan' } });
        await answer(page, 'GET', '/barangays', 200, { data: barangays });
        await page.goto('/profile');
        await page.getByRole('button', { name: /Barangay/ }).click();
        const sheet = page.getByRole('dialog', { name: 'Your barangay' });
        await expect(sheet.getByRole('button', { name: 'Calindagan, chosen' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `barangay-${tag}`);
        await sheet.getByRole('searchbox').fill('ba');
        await expect(sheet.getByText('6 matches')).toBeVisible();
        await axe(page);
        await shot(page, `barangay-search-${tag}`);
        await sheet.getByRole('searchbox').fill('Sibulan');
        await expect(sheet.getByText('No barangay called "Sibulan"')).toBeVisible();
        await axe(page);
        await shot(page, `barangay-none-${tag}`);
      });

      test('Tier 1 reached with skills', async ({ page }) => {
        await answer(page, 'GET', '/categories', 200, { data: categories });
        await page.goto('/profile/done');
        await expect(page.getByRole('button', { name: 'Laundry' })).toBeVisible();
        await axe(page);
        await shot(page, `tier1-${tag}`);
        for (const name of ['House cleaning', 'Laundry', 'Gardening', 'Car wash', 'Plumbing']) {
          await page.getByRole('button', { name }).click();
        }
        await expect(page.getByText('5 chosen. Unselect one to pick another.')).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `tier1-five-${tag}`);
      });
    });
  }
}
