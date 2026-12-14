import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './support/test';
import { u0Tokens } from './fixtures/u0-tokens';
import { openApp } from './support/app';

const frames = [
  { width: 360, height: 760 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });

      test('the offline banner sits under the title with the u0 look', async ({
        page,
        context,
      }) => {
        // Browse and My tasks have their own offline copy (rows from this visit), so the shell's banner is checked on Wallet.
        await openApp(page, '/wallet');
        await page.evaluate(() => document.fonts.ready);
        const status = page.getByRole('status').filter({ hasText: 'You are offline.' });
        await expect(status).toHaveCount(0);

        await context.setOffline(true);
        await expect(status).toBeVisible();
        await expect(status).toHaveText(
          'You are offline. Anything that needs a connection will say so.',
        );

        const card = status.locator('p');
        const box = (await card.boundingBox())!;
        const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
        const bell = (await page.getByRole('link', { name: 'Notifications' }).boundingBox())!;
        const main = (await page.getByRole('main').boundingBox())!;
        const inset = width >= 1024 ? 24 : 16;

        expect(box.y).toBeGreaterThanOrEqual(title.y + title.height);
        expect(box.y).toBeGreaterThanOrEqual(bell.y + bell.height);
        expect(box.x).toBeCloseTo(main.x + inset, 0);
        expect(box.width).toBeCloseTo(main.width - 2 * inset, 0);
        if (width < 1024) {
          const tabs = (await page.getByTestId('tab-bar').boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);
        }

        const style = await card.evaluate((el) => {
          const s = getComputedStyle(el);
          return {
            bg: s.backgroundColor,
            fg: s.color,
            radius: s.borderRadius,
            size: s.fontSize,
            padding: s.padding,
            marginBottom: s.marginBottom,
          };
        });
        expect(style).toEqual({
          bg: hexToRgb(u0Tokens['--fg']![theme]),
          fg: hexToRgb(u0Tokens['--bg']![theme]),
          radius: '12px',
          size: '14px',
          padding: '10px 12px',
          marginBottom: '12px',
        });
        const icon = (await card.locator('svg').boundingBox())!;
        expect(icon.width).toBeCloseTo(18, 0);
        expect(icon.height).toBeCloseTo(18, 0);

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
          .analyze();
        expect(results.violations).toEqual([]);

        await context.setOffline(false);
        await expect(status).toHaveCount(0);
      });
    });
  }
}
