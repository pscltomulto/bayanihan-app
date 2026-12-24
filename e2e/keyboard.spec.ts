import { expect, test, type Page } from './support/test';
import { openApp } from './support/app';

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
    'Area: All Dumaguete',
    'Filters',
    'List',
    'OpenFreeMap',
    'OpenStreetMap contributors',
    'Open map',
    'Carry groceries from Lee Plaza to my house',
    'Fix a leaking kitchen faucet',
    'Hugas ng kotse sa Rizal Boulevard',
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
      // The map is held loading so the stops never depend on the machine having WebGL; a drawn
      // map adds none (its canvas is out of the tab order), and its credits show either way.
      await page.route(/\/assets\/maplibre-/, () => {});
      await openApp(page);
      // The tab order is only complete once the list is in; the last task marks that.
      await expect(page.getByText('Hugas ng kotse sa Rizal Boulevard')).toBeVisible();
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

    test('the skip link moves focus to the main content without a history entry', async ({
      page,
    }) => {
      const historyLength = await page.evaluate(() => history.length);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();
      expect(page.url()).not.toContain('#');
      expect(await page.evaluate(() => history.length)).toBe(historyLength);
    });

    test('the skip link stays hidden until focused, even with text at 200%', async ({ page }) => {
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      const skip = page.getByRole('link', { name: 'Skip to main content' });
      const hidden = (await skip.boundingBox())!;
      expect(hidden.width).toBeLessThanOrEqual(1);
      expect(hidden.height).toBeLessThanOrEqual(1);
      await page.keyboard.press('Tab');
      const shown = (await skip.boundingBox())!;
      expect(shown.y).toBeGreaterThanOrEqual(0);
      expect(shown.height).toBeGreaterThanOrEqual(44);
    });
  });
}
