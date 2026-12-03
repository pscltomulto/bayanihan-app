import { expect, test } from './support/test';
import { answer, asUser, axe, frames, noSideScroll, shot, tier0 } from './support/screens';

const mustAccept = {
  ...tier0,
  post_blocked_reason: 'consent_required',
  consent: {
    required: true,
    terms_version: '2026-12-01',
    privacy_version: '2026-12-01',
    accepted_at: null,
  },
};

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const tag = `${width}-${theme}`;

      test('Before you start, default and save failed', async ({ page }) => {
        await asUser(page, mustAccept);
        await page.goto('/');
        await expect(page).toHaveURL(/\/start$/);
        await expect(page.getByRole('button', { name: 'I agree and continue' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `consent-${tag}`);
        await answer(page, 'POST', '/me/consents', 500, { message: 'Server Error' });
        await page.getByRole('button', { name: 'I agree and continue' }).click();
        await expect(page.getByRole('alert')).toContainText('Could not save your answer.');
        await axe(page);
        await shot(page, `consent-failed-${tag}`);
      });

      test('First run and the Browse setup card', async ({ page }) => {
        await asUser(page, tier0);
        await page.goto('/first-run');
        await expect(page.getByRole('link', { name: 'Set up my profile' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `first-run-${tag}`);
        await page.getByRole('link', { name: 'Look around first' }).click();
        await expect(page.getByRole('region', { name: 'Finish your profile' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `browse-card-${tag}`);
      });
    });
  }
}
