import { expect, test } from './support/test';
import { answer, asUser, axe, frames, noSideScroll, shot, tier0 } from './support/screens';

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const tag = `${width}-${theme}`;

      test('ID check: pending and rejected', async ({ page }) => {
        await answer(page, 'GET', '/me/verification', 200, {
          data: {
            status: 'pending',
            submitted_at: '2026-11-25T01:12:00Z',
            reject_reason: null,
            reviewed_at: null,
          },
        });
        await page.goto('/verify/status');
        await expect(
          page.getByRole('heading', { level: 2, name: 'Waiting for review' }),
        ).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `check-pending-${tag}`);
        await page.unroute('**/api/v1/me/verification');
        await answer(page, 'GET', '/me/verification', 200, {
          data: {
            status: 'rejected',
            submitted_at: '2026-11-25T01:12:00Z',
            reject_reason: 'blurry',
            reviewed_at: '2026-11-26T01:12:00Z',
          },
        });
        await page.reload();
        await expect(
          page.getByRole('heading', { level: 2, name: 'Your ID was not approved' }),
        ).toBeVisible();
        await axe(page);
        await shot(page, `check-rejected-${tag}`);
      });

      test('Welcome back sheet and blocked Post', async ({ page }) => {
        await asUser(page, {
          display_name: 'Lea Mendoza',
          tier: 2,
          reverify_required: true,
          can_post: false,
          post_blocked_reason: 'reverify_required',
        });
        await page.goto('/');
        await expect(page.getByRole('dialog', { name: 'Welcome back, Lea' })).toBeVisible();
        await axe(page);
        await shot(page, `welcome-back-${tag}`);
        await page.getByRole('button', { name: 'Later' }).click();
        await page.goto('/post');
        await expect(
          page.getByRole('heading', { level: 2, name: 'Verify your ID again to post' }),
        ).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `post-blocked-${tag}`);
      });

      test('Post for a tier 0 account', async ({ page }) => {
        await asUser(page, tier0);
        await page.goto('/post');
        await expect(
          page.getByRole('heading', { level: 2, name: 'Finish your profile to post' }),
        ).toBeVisible();
        await axe(page);
      });
    });
  }
}
