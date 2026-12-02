import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { startSwitchServer } from './support/switch-server';

test.describe.configure({ mode: 'serial' });

let server: Awaited<ReturnType<typeof startSwitchServer>>;
let buildA: string;
let buildB: string;

function build(id: string, outDir: string) {
  execFileSync(
    'npx',
    ['vite', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'],
    {
      env: { ...process.env, VITE_API_URL: 'http://localhost:8000', VITE_BUILD_ID: id },
      stdio: 'inherit',
    },
  );
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const base = resolve('dist-e2e', String(test.info().workerIndex));
  buildA = resolve(base, 'a');
  buildB = resolve(base, 'b');
  build('a', buildA);
  build('b', buildB);
  server = await startSwitchServer(buildA);
});

test.afterAll(async () => {
  await server?.close();
});

test.beforeEach(() => {
  server.serve(buildA);
});

const prompt = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'A new version is ready' });
const appBuild = (page: Page) => page.locator('meta[name="app-build"]').getAttribute('content');

async function openA(page: Page) {
  await page.goto(server.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  expect(await appBuild(page)).toBe('a');
  await page.evaluate(() => {
    (window as unknown as { stay: number }).stay = 1;
  });
}

async function deployB(page: Page) {
  server.serve(buildB);
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update();
  });
}

test('the first install shows no prompt', async ({ page }) => {
  await openA(page);
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return (
      registration?.active?.state === 'activated' &&
      !registration.installing &&
      !registration.waiting
    );
  });
  await expect(prompt(page)).toHaveCount(0);
});

test('with two tabs open, Reload reloads only the tab where it was tapped', async ({ context }) => {
  const first = await context.newPage();
  await openA(first);
  const second = await context.newPage();
  await openA(second);

  await deployB(first);
  await expect(prompt(first)).toBeVisible();
  await expect(prompt(second)).toBeVisible();

  await second.evaluate(() => {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      (window as unknown as { takenOver: boolean }).takenOver = true;
    });
  });
  await first.getByRole('button', { name: 'Reload' }).click();
  await expect(first.locator('meta[name="app-build"]')).toHaveAttribute('content', 'b');
  await second.waitForFunction(() => (window as unknown as { takenOver?: boolean }).takenOver);
  await second.waitForTimeout(1000);
  expect(await second.evaluate(() => (window as unknown as { stay?: number }).stay)).toBe(1);
  expect(await appBuild(second)).toBe('a');
  await expect(prompt(second)).toBeVisible();

  await second.getByRole('button', { name: 'Reload' }).click();
  await expect(second.locator('meta[name="app-build"]')).toHaveAttribute('content', 'b');
});

for (const visit of ['first', 'returning'] as const) {
  test(`on a ${visit} visit a new deploy shows the prompt, waits, and Reload opens it`, async ({
    page,
  }) => {
    await openA(page);
    if (visit === 'returning') {
      await page.reload();
      await page.evaluate(() => {
        (window as unknown as { stay: number }).stay = 1;
      });
    }
    await deployB(page);

    await expect(prompt(page)).toBeVisible();
    await page.waitForTimeout(3000);
    expect(await page.evaluate(() => (window as unknown as { stay?: number }).stay)).toBe(1);
    expect(await appBuild(page)).toBe('a');

    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(page.locator('meta[name="app-build"]')).toHaveAttribute('content', 'b');
    await expect(prompt(page)).toHaveCount(0);
  });
}

test('Reload still opens the new version when the phone has gone offline', async ({
  page,
  context,
}) => {
  await openA(page);
  await deployB(page);
  await expect(prompt(page)).toBeVisible();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.locator('meta[name="app-build"]')).toHaveAttribute('content', 'b');
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeVisible();
});

test('the prompt sits above the tab bar or at the foot of the column, clear of +, and passes axe', async ({
  page,
}) => {
  await openA(page);
  await deployB(page);
  await expect(prompt(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  for (const [width, height] of [
    [360, 760],
    [768, 1024],
    [1280, 800],
  ] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme });
      const toast = prompt(page).locator(':scope > div > div');
      const box = (await toast.boundingBox())!;
      const main = (await page.getByRole('main').boundingBox())!;

      expect(box.height).toBeGreaterThanOrEqual(48);
      if (width < 1024) {
        const tabs = (await page.getByTestId('tab-bar').boundingBox())!;
        const plus = (await page
          .getByTestId('tab-bar')
          .getByRole('link', { name: 'Post a task' })
          .boundingBox())!;
        expect(tabs.y - (box.y + box.height)).toBeCloseTo(16, 0);
        expect(box.y + box.height).toBeLessThan(plus.y);
        expect(box.x).toBeCloseTo(main.x + 16, 0);
        expect(box.width).toBeCloseTo(main.width - 32, 0);
      } else {
        expect(height - (box.y + box.height)).toBeCloseTo(24, 0);
        expect(box.x).toBeCloseTo(main.x + 24, 0);
        const insetDeclared = await toast.evaluate((el) => {
          const gap = el.parentElement!;
          let found = false;
          const walk = (rules: CSSRuleList) => {
            for (const rule of rules) {
              if (rule instanceof CSSMediaRule && !matchMedia(rule.conditionText).matches) continue;
              if (
                rule instanceof CSSStyleRule &&
                gap.matches(rule.selectorText) &&
                rule.style
                  .getPropertyValue('padding-bottom')
                  .includes('env(safe-area-inset-bottom)')
              ) {
                found = true;
              }
              if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
            }
          };
          for (const sheet of document.styleSheets) walk(sheet.cssRules);
          return found;
        });
        expect(insetDeclared).toBe(true);
      }

      const reload = page.getByRole('button', { name: 'Reload' });
      const hit = await reload.evaluate((el) => {
        const before = getComputedStyle(el, '::before');
        const rect = el.getBoundingClientRect();
        return { height: rect.height + 2 * -parseFloat(before.top), width: rect.width };
      });
      expect(hit.height).toBeGreaterThanOrEqual(44);
      expect(hit.width).toBeGreaterThanOrEqual(44);

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      expect(results.violations).toEqual([]);
      await page.screenshot({ path: `test-results/shots/update-${width}-${theme}.png` });
    }
  }
});

test('at 200 % text the prompt still clears the taller tab bar, and the last content scrolls clear of it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await openA(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
    const filler = document.createElement('div');
    filler.style.height = '2000px';
    const last = document.createElement('p');
    last.id = 'last-content';
    last.textContent = 'Last line of the screen';
    document.querySelector('main')!.append(filler, last);
  });
  await deployB(page);
  await expect(prompt(page)).toBeVisible();

  const toast = prompt(page).locator(':scope > div > div');
  const tabs = (await page.getByTestId('tab-bar').boundingBox())!;
  const box = (await toast.boundingBox())!;
  expect(tabs.height).toBeGreaterThan(72);
  expect(tabs.y - (box.y + box.height)).toBeGreaterThanOrEqual(16 - 0.5);
  expect(tabs.y - (box.y + box.height)).toBeLessThanOrEqual(32 + 0.5);

  await expect
    .poll(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const last = (await page.locator('#last-content').boundingBox())!;
      const top = (await toast.boundingBox())!.y;
      return last.y + last.height <= top + 0.5;
    })
    .toBe(true);
});
