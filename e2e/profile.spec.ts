import { expect, test } from './support/test';
import { answer, asUser, axe, frames, noSideScroll, shot, tier0 } from './support/screens';

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const tag = `${width}-${theme}`;

      test('Your profile: empty, photo sheet, refused name, too many and offline', async ({
        page,
        context,
      }) => {
        await asUser(page, tier0);
        await page.goto('/profile');
        await expect(page.getByRole('progressbar', { name: '1 of 5 done' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `profile-${tag}`);

        await page.getByRole('button', { name: 'Add photo' }).click();
        await expect(page.getByRole('dialog', { name: 'Profile photo' })).toBeVisible();
        await axe(page);
        await shot(page, `profile-photo-sheet-${tag}`);
        await page.getByRole('button', { name: 'Cancel' }).click();

        await page.getByRole('textbox', { name: 'Your name' }).fill('L');
        await page.getByRole('button', { name: 'Save profile' }).click();
        await expect(page.getByText('Your name needs at least 2 characters.')).toBeVisible();
        await axe(page);
        await shot(page, `profile-name-${tag}`);

        await answer(page, 'PATCH', '/me', 429, {
          message: 'Too many requests.',
          code: 'TOO_MANY_REQUESTS',
          errors: { retry_after: 45 },
        });
        await page.getByRole('textbox', { name: 'Your name' }).fill('Lea Mendoza');
        await page.getByRole('button', { name: 'Save profile' }).click();
        await expect(page.locator('[data-countdown]')).toContainText('Too many changes at once.');
        await axe(page);
        await shot(page, `profile-429-${tag}`);

        await context.setOffline(true);
        await expect(page.getByText(/What you typed is kept on this phone/)).toBeVisible();
        await axe(page);
        await shot(page, `profile-offline-${tag}`);
      });

      test('Your profile: suspended', async ({ page }) => {
        await asUser(page, {
          status: 'suspended',
          suspended_reason: 'Repeated no-shows on accepted tasks.',
        });
        await page.goto('/profile');
        await expect(
          page.getByRole('heading', { level: 1, name: 'Your account is suspended' }),
        ).toBeVisible();
        await axe(page);
        await shot(page, `profile-suspended-${tag}`);
      });
    });
  }
}
