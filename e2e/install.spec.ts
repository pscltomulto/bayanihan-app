import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const title = 'Add Bayanihan to your home screen';
const iPhoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const frames = [
  [360, 760],
  [768, 1024],
  [1280, 800],
] as const;

async function offerAndroidInstall(page: Page, outcome: 'accepted' | 'dismissed' = 'accepted') {
  await page.evaluate((choice) => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        (window as unknown as { prompted: number }).prompted =
          ((window as unknown as { prompted?: number }).prompted ?? 0) + 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: choice, platform: 'web' }),
    });
    window.dispatchEvent(event);
  }, outcome);
}

function row(page: Page) {
  return page.getByRole('main').getByRole('button', { name: 'Install app' });
}

async function checkSheet(page: Page, name: string) {
  for (const [width, height] of frames) {
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme });
      const sheet = page.getByRole('dialog', { name: title });
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((animation) => animation.finished)),
      );
      const box = (await sheet.boundingBox())!;
      const column = width >= 1024 ? { x: 96, width: width - 96 } : { x: 0, width };
      expect(box.y + box.height).toBeCloseTo(height, 0);
      expect(box.width).toBeCloseTo(Math.min(column.width, 600), 0);
      expect(box.x + box.width / 2).toBeCloseTo(column.x + column.width / 2, 0);
      expect(
        await sheet
          .locator('[aria-hidden="true"]')
          .first()
          .evaluate((el) => el.tagName),
      ).toBe('svg');
      const steps = sheet.getByRole('list');
      if (await steps.count()) {
        const list = (await steps.boundingBox())!;
        expect(list.x + list.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
      }
      const radius = await sheet.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
      expect(radius).toBe('20px');
      for (const button of await sheet.getByRole('button').all()) {
        const b = (await button.boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(48);
      }
      if (width < 1024) {
        const tabs = (await page.getByTestId('tab-bar').boundingBox())!;
        const covered = await page.evaluate(
          ([x, y]) => !document.elementFromPoint(x!, y!)?.closest('[data-testid="tab-bar"]'),
          [tabs.x + 10, tabs.y + tabs.height / 2],
        );
        expect(covered).toBe(true);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      expect(results.violations).toEqual([]);
      await page.screenshot({ path: `test-results/shots/install-${name}-${width}-${theme}.png` });
    }
  }
}

test.describe('Android', () => {
  test('the Me row is hidden until the browser offers to install', async ({ page }) => {
    await page.goto('/me');
    await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
    await expect(row(page)).toHaveCount(0);
    await offerAndroidInstall(page);
    await expect(row(page)).toBeVisible();
  });

  test('the Me row opens the sheet and Install app calls the browser prompt', async ({ page }) => {
    await page.goto('/me');
    await page.evaluate(() => document.fonts.ready);
    await offerAndroidInstall(page);
    await row(page).click();
    const sheet = page.getByRole('dialog', { name: title });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(
      'Opens in one tap, loads faster on mobile data, and you will see replies sooner.',
    );
    await checkSheet(page, 'android');

    await sheet.getByRole('button', { name: 'Install app' }).click();
    expect(await page.evaluate(() => (window as unknown as { prompted?: number }).prompted)).toBe(
      1,
    );
    await expect(sheet).toHaveCount(0);
    await expect(row(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeFocused();
  });

  test('after appinstalled the row is gone', async ({ page }) => {
    await page.goto('/me');
    await offerAndroidInstall(page);
    await expect(row(page)).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(row(page)).toHaveCount(0);
  });
});

test.describe('iPhone', () => {
  test.use({ userAgent: iPhoneSafari, viewport: { width: 390, height: 844 } });

  test('the Me row opens the Add to Home Screen steps', async ({ page }) => {
    await page.goto('/me');
    await page.evaluate(() => document.fonts.ready);
    await row(page).click();
    const sheet = page.getByRole('dialog', { name: title });
    await expect(sheet.getByRole('listitem')).toHaveText([
      'Tap Share (the square with an arrow) in Safari’s toolbar.',
      'Choose Add to Home Screen.',
      'Open Bayanihan from your Home Screen.',
    ]);
    await checkSheet(page, 'iphone');

    await sheet.getByRole('button', { name: 'Got it' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(row(page)).toBeFocused();
  });
});
