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

test.describe('1280 px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the Me hub and the pages it opens share one centred column', async ({ page }) => {
    await asUser(page, { display_name: 'Lea Mendoza' });
    const columns: { path: string; left: number; right: number; width: number }[] = [];
    for (const path of ['/me', '/me/edit', '/me/standing', '/me/devices', '/me/help']) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      columns.push({
        path,
        ...(await page
          .locator('main > div:has(h1), main > h1 + div')
          .first()
          .evaluate((column) => {
            const main = column.parentElement!.getBoundingClientRect();
            const box = column.getBoundingClientRect();
            return {
              left: Math.round(box.left - main.left),
              right: Math.round(main.right - box.right),
              width: Math.round(box.width),
            };
          })),
      });
    }
    for (const column of columns) {
      expect(Math.abs(column.left - column.right), column.path).toBeLessThanOrEqual(1);
      expect(column.width, column.path).toBe(columns[0]!.width);
    }
  });
});
