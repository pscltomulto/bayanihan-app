import { ana, feed } from './fixtures/tasks';
import { setGeolocation } from './support/geo';
import { axe, frames, noSideScroll } from './support/screens';
import { expect, test, type Locator, type Page } from './support/test';

const first = feed[0]!;
const day = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `test-results/shots/u2u3-${name}.png` });
}

async function tabTo(page: Page, target: Locator, max = 40) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

// A Radix radio group is one tab stop; the arrow keys move between its radios.
async function arrowTo(page: Page, target: Locator) {
  const group = target.locator('..');
  for (let i = 0; i < 40; i++) {
    if (await group.evaluate((el) => el.contains(document.activeElement))) break;
    await page.keyboard.press('Tab');
  }
  for (let i = 0; i < 20; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowRight');
  }
  await expect(target).toBeFocused();
  await page.keyboard.press('Space');
  await expect(target).toHaveAttribute('aria-checked', 'true');
}

async function fillStep1(page: Page) {
  await page.getByRole('radio', { name: 'Repairs' }).click();
  await page.getByRole('textbox', { name: /Title/ }).fill('Clean the roof gutter');
  await page
    .getByRole('textbox', { name: /Description/ })
    .fill('One-storey house, about 12 m of gutter along the front.');
}

async function fillStep3(page: Page) {
  await page.getByLabel('Date').fill(day());
  await page.getByLabel('Time').fill('17:00');
  await page.getByRole('textbox', { name: 'Your offer' }).fill('400');
  await expect(page.getByRole('list', { name: 'What the offer pays' })).toContainText('20 pts');
}

test.beforeEach(async ({ context }) => {
  await setGeolocation(context, { latitude: 9.3068, longitude: 123.3054, accuracy: 40 });
});

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const name = (screen: string) => `${screen}-${width}-${theme}`;

      test('browse, filters, map, task and profile pass axe', async ({ page }) => {
        await page.goto('/');
        await expect(
          page.getByRole('region', { name: 'Open tasks' }).getByRole('article').first(),
        ).toBeVisible();
        await noSideScroll(page);
        await shot(page, name('browse'));
        await axe(page);

        await page.getByRole('button', { name: 'Filters', exact: true }).click();
        await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
        await axe(page);
        await shot(page, name('filters'));
        await page.keyboard.press('Escape');

        await page.goto('/?view=map');
        await expect(page.getByText('Approximate areas only')).toBeVisible();
        await page.getByRole('button', { name: new RegExp(`^${first.barangay.name}: `) }).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('group', { name: 'Selected area' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('map'));

        await page.goto(`/tasks/${first.ulid}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByText(`Approximate area in ${first.barangay.name}`)).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('task'));

        await page.goto(`/users/${ana.ulid}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('profile'));
      });

      test('every post step, review and the posted screen pass axe', async ({ page }) => {
        await page.goto('/post');
        await expect(page.getByRole('heading', { name: 'Step 1 of 3 · What' })).toBeVisible();
        await fillStep1(page);
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('post-1'));

        await page.getByRole('button', { name: 'Next: where' }).click();
        await page.getByRole('button', { name: 'Use my location' }).click();
        await expect(page.getByRole('heading', { name: 'Found you' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('post-2'));

        await page.getByRole('button', { name: 'Next: when and points' }).click();
        await fillStep3(page);
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('post-3'));

        await page.getByRole('button', { name: 'Review' }).click();
        await expect(page.getByRole('heading', { name: 'Check your task' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('review'));

        await page.getByRole('button', { name: /^Post task · hold 400 pts$/ }).click();
        await expect(page.getByRole('heading', { name: 'Your task is live' })).toBeVisible();
        await noSideScroll(page);
        await axe(page);
        await shot(page, name('posted'));
      });
    });
  }
}

test.describe('keyboard only, 360 × 640', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('no focused target on Browse hides under the tab bar (WCAG 2.4.11)', async ({ page }) => {
    await page.goto('/');
    const cards = page.getByRole('region', { name: 'Open tasks' }).getByRole('article');
    await expect(cards.first()).toBeVisible();
    const bar = await page.getByTestId('tab-bar').boundingBox();
    let checked = 0;
    for (let n = 0; n < 60; n++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element || !element.closest('main article')) return null;
        const { top, bottom } = element.getBoundingClientRect();
        return { top, bottom, name: element.textContent?.trim().slice(0, 40) ?? '' };
      });
      if (!focused) continue;
      checked += 1;
      expect(focused.bottom, `"${focused.name}" ends under the tab bar`).toBeLessThanOrEqual(
        bar!.y,
      );
      expect(focused.top).toBeGreaterThanOrEqual(0);
    }
    expect(checked).toBeGreaterThan(3);
  });
});

test.describe('keyboard only, 360 px', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  test('browse, a filter and a task are reached with the keyboard alone', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('region', { name: 'Open tasks' }).getByRole('article').first(),
    ).toBeVisible();
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    await tabTo(page, filters);
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    const laundry = sheet.getByRole('radio', { name: 'Laundry' });
    await arrowTo(page, laundry);
    await tabTo(page, sheet.getByRole('button', { name: /^Show tasks/ }));
    await page.keyboard.press('Enter');
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/category=laundry/);
    await expect(page.getByRole('button', { name: /^Filters, 1 on/ })).toBeFocused();

    const link = page
      .getByRole('region', { name: 'Open tasks' })
      .getByRole('link', { name: first.title });
    await tabTo(page, link);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/tasks/${first.ulid}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('a task is posted with the keyboard alone, from step 1 to Task posted', async ({ page }) => {
    await page.goto('/post');
    const repairs = page.getByRole('radio', { name: 'Repairs' });
    await arrowTo(page, repairs);
    const title = page.getByRole('textbox', { name: /Title/ });
    await tabTo(page, title);
    await page.keyboard.type('Clean the roof gutter');
    const description = page.getByRole('textbox', { name: /Description/ });
    await tabTo(page, description);
    await page.keyboard.type('One-storey house, about 12 m of gutter along the front.');
    await tabTo(page, page.getByRole('button', { name: 'Next: where' }));
    await page.keyboard.press('Enter');

    await tabTo(page, page.getByRole('button', { name: 'Use my location' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Found you' })).toBeFocused();
    await tabTo(page, page.getByRole('button', { name: 'Next: when and points' }));
    await page.keyboard.press('Enter');

    const date = page.getByLabel('Date');
    await tabTo(page, date);
    await date.fill(day());
    const time = page.getByLabel('Time');
    await tabTo(page, time);
    await time.fill('17:00');
    await tabTo(page, page.getByRole('textbox', { name: 'Your offer' }));
    await page.keyboard.type('400');
    await expect(page.getByRole('list', { name: 'What the offer pays' })).toContainText('20 pts');
    await tabTo(page, page.getByRole('button', { name: 'Review' }));
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { name: 'Check your task' })).toBeVisible();
    await tabTo(page, page.getByRole('button', { name: /^Post task · hold 400 pts$/ }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Your task is live' })).toBeFocused();
  });
});

test.describe('text at 200 %, 360 px', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  async function bigText(page: Page, action: Locator) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await noSideScroll(page);
    await action.scrollIntoViewIfNeeded();
    await expect(action).toBeInViewport();
  }

  test('browse, the map, a task and a profile wrap and keep their actions', async ({ page }) => {
    await page.goto('/');
    const list = page.getByRole('region', { name: 'Open tasks' });
    await expect(list.getByRole('article').first()).toBeVisible();
    await bigText(page, list.getByRole('link', { name: first.title }));
    await bigText(page, page.getByRole('button', { name: 'Filters', exact: true }));

    await page.goto('/?view=map');
    await expect(page.getByText('Approximate areas only')).toBeVisible();
    await bigText(page, page.getByRole('radio', { name: 'List' }));

    await page.goto(`/tasks/${first.ulid}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await bigText(page, page.getByRole('link', { name: ana.display_name }).first());

    await page.goto(`/users/${ana.ulid}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await noSideScroll(page);
  });

  test('each post step and review wrap and keep their next action', async ({ page }) => {
    await page.goto('/post');
    await fillStep1(page);
    await bigText(page, page.getByRole('button', { name: 'Next: where' }));
    await page.getByRole('button', { name: 'Next: where' }).click();
    await page.getByRole('button', { name: 'Use my location' }).click();
    await bigText(page, page.getByRole('button', { name: 'Next: when and points' }));
    await page.getByRole('button', { name: 'Next: when and points' }).click();
    await fillStep3(page);
    await bigText(page, page.getByRole('button', { name: 'Review' }));
    await page.getByRole('button', { name: 'Review' }).click();
    await bigText(page, page.getByRole('button', { name: /^Post task · hold 400 pts$/ }));
  });
});
