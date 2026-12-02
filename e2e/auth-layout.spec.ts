import { expect, test } from './support/test';

test.use({ signedIn: false });

const frames = [
  { width: 360, height: 760 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

for (const { width, height } of frames) {
  test.describe(`signed out at ${width} px`, () => {
    test.use({ viewport: { width, height } });

    test('the app opens on Welcome with no tab bar, rail or horizontal scroll', async ({
      page,
    }) => {
      await page.goto('/wallet');
      await expect(page).toHaveURL(/\/welcome$/);
      await expect(page.getByRole('button', { name: 'Continue with phone number' })).toBeVisible();
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await expect(page.getByTestId('tab-bar')).toHaveCount(0);
      await expect(page.getByTestId('nav-rail')).toHaveCount(0);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test('the sign-in column is the u1 width for the screen', async ({ page }) => {
      await page.goto('/sign-in');
      const field = page.getByRole('textbox', { name: 'Mobile number' });
      await expect(field).toBeVisible();
      const button = (await page.getByRole('button', { name: 'Send code' }).boundingBox())!;
      const expected = width >= 1024 ? 400 : width >= 768 ? 480 - 32 : width - 32;
      expect(button.width).toBeCloseTo(expected, 0);
      if (width >= 1024) expect(button.x).toBeGreaterThan(width / 2);
    });
  });
}
