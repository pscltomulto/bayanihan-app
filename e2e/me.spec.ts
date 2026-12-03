import { expect, test } from './support/test';
import { answer, asUser, axe, frames, noSideScroll, shot, tier0 } from './support/screens';

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const tag = `${width}-${theme}`;

      test('Me at tier 0 and tier 1, and What tiers mean', async ({ page }) => {
        await asUser(page, { ...tier0, phone: '+639175550123' });
        await page.goto('/me');
        await expect(page.getByRole('region', { name: 'Finish your profile' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `me-tier0-${tag}`);
        await page.unroute('**/api/v1/me');
        await asUser(page, {
          display_name: 'Lea Mendoza',
          barangay: { key: 'calindagan', name: 'Calindagan' },
        });
        await page.reload();
        await expect(page.getByRole('region', { name: 'Next: verify your ID' })).toBeVisible();
        await axe(page);
        await shot(page, `me-tier1-${tag}`);
        await page.getByRole('link', { name: 'What tiers mean' }).click();
        await expect(page.getByText('You are here')).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `tiers-${tag}`);
      });

      test('Me with an ID check not approved', async ({ page }) => {
        await asUser(page, { display_name: 'Lea Mendoza', verification: { status: 'rejected' } });
        await answer(page, 'GET', '/me/verification', 200, {
          data: {
            status: 'rejected',
            submitted_at: '2026-11-25T01:12:00Z',
            reject_reason: 'blurry',
            reviewed_at: '2026-11-25T05:00:00Z',
          },
        });
        await page.goto('/me');
        await expect(page.getByText('The photos were not clear enough to read.')).toBeVisible();
        await axe(page);
        await shot(page, `me-rejected-${tag}`);
      });
    });
  }
}
