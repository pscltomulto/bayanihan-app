import { test } from '@playwright/test';
import { openApp } from './support/app';

const frames = [
  { width: 360, height: 760 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });

      test('screenshot for review', async ({ page }) => {
        await openApp(page);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-results/shots/${width}-${theme}.png` });
      });

      test('offline screenshot for review', async ({ page, context }) => {
        await openApp(page);
        await page.evaluate(() => document.fonts.ready);
        await context.setOffline(true);
        await page.getByText('You are offline.').waitFor();
        await page.screenshot({ path: `test-results/shots/offline-${width}-${theme}.png` });
      });
    });
  }
}
