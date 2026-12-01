import { expect, test, type Page } from '@playwright/test';

async function focusedName(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    return el.getAttribute('aria-label') ?? el.innerText.trim();
  });
}

const orders = {
  360: [
    'Skip to main content',
    'Notifications',
    'Browse',
    'My tasks',
    'Post a task',
    'Wallet',
    'Me',
  ],
  1280: [
    'Skip to main content',
    'Post a task',
    'Browse',
    'My tasks',
    'Wallet',
    'Me',
    'Notifications',
  ],
} as const;

for (const [width, order] of Object.entries(orders)) {
  test.describe(`keyboard at ${width} px`, () => {
    test.use({ viewport: { width: Number(width), height: 800 } });

    test.beforeEach(async ({ page }) => {
      await page.goto('/');
    });

    test('Tab visits the skip link, then every control in visual order', async ({ page }) => {
      for (const name of order) {
        await page.keyboard.press('Tab');
        expect(await focusedName(page)).toBe(name);
      }
    });

    test('Enter on My tasks opens it and focus lands on its heading', async ({ page }) => {
      for (let i = 0; i < order.indexOf('My tasks') + 1; i++) await page.keyboard.press('Tab');
      expect(await focusedName(page)).toBe('My tasks');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/my-tasks$/);
      await expect(page).toHaveTitle('My tasks · Bayanihan');
      await expect(page.getByRole('heading', { level: 1, name: 'My tasks' })).toBeFocused();
    });

    test('the skip link moves focus to the main content', async ({ page }) => {
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();
    });
  });
}
