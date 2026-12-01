import { expect, test } from '@playwright/test';
import { openApp } from './support/app';

test.use({ viewport: { width: 360, height: 760 } });

test('Back restores the scroll position while focus returns to the heading', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const filler = document.createElement('div');
    filler.style.height = '3000px';
    document.getElementById('main')!.append(filler);
    window.scrollTo(0, 1200);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1200);

  await page.getByTestId('tab-bar').getByRole('link', { name: 'My tasks' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My tasks' })).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('heading', { level: 1 })).not.toBeFocused();

  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1200);
});
