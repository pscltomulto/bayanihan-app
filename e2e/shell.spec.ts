import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from './support/test';
import { u0Tokens } from './fixtures/u0-tokens';
import { openApp } from './support/app';
import { asUser, noSideScroll } from './support/screens';

const widths = [360, 768, 1280] as const;
const themes = ['light', 'dark'] as const;
const heights = { 360: 760, 768: 1024, 1280: 800 } as const;

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

async function insetDeclarers(target: Locator, property: string, inset: string) {
  return target.evaluate(
    (el, [prop, name]) => {
      const declares = (node: Element) => {
        let found = false;
        const walk = (rules: CSSRuleList) => {
          for (const rule of rules) {
            if (rule instanceof CSSMediaRule && !matchMedia(rule.conditionText).matches) continue;
            if (rule instanceof CSSStyleRule && node.matches(rule.selectorText)) {
              if (rule.style.getPropertyValue(prop!).includes(`env(${name})`)) found = true;
            }
            if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
          }
        };
        for (const sheet of document.styleSheets) walk(sheet.cssRules);
        return found;
      };
      let count = 0;
      for (let node: Element | null = el; node; node = node.parentElement) {
        if (declares(node)) count++;
      }
      return count;
    },
    [property, inset],
  );
}

function mainNav(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

for (const width of widths) {
  for (const theme of themes) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height: heights[width] }, colorScheme: theme });

      test.beforeEach(async ({ page }) => {
        await openApp(page);
        await page.evaluate(() => document.fonts.ready);
      });

      test('every colour token resolves to its u0 colour', async ({ page }) => {
        const expected = Object.fromEntries(
          Object.entries(u0Tokens).map(([name, value]) => [name, value[theme]]),
        );
        const pairs = await page.evaluate((tokens) => {
          const probe = document.createElement('i');
          document.body.append(probe);
          const resolve = (value: string) => {
            probe.style.color = value;
            return getComputedStyle(probe).color;
          };
          const result = Object.entries(tokens).map(([name, value]) => ({
            name,
            declared: getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
            actual: resolve(`var(${name})`),
            expected: resolve(value),
          }));
          probe.remove();
          return result;
        }, expected);
        expect(pairs).toHaveLength(27);
        for (const { name, declared, actual, expected: want } of pairs) {
          expect.soft(declared, `${name} is declared`).not.toBe('');
          expect.soft(actual, name).toBe(want);
        }
      });

      test('the page background and text use the tokens', async ({ page }) => {
        const body = await page.evaluate(() => {
          const style = getComputedStyle(document.body);
          return { bg: style.backgroundColor, fg: style.color };
        });
        expect(body.bg).toBe(hexToRgb(u0Tokens['--bg']![theme]));
        expect(body.fg).toBe(hexToRgb(u0Tokens['--fg']![theme]));
      });

      test('there is no horizontal scroll', async ({ page }) => {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });

      test('exactly one Main navigation is shown, the right one for the width', async ({
        page,
      }) => {
        await expect(mainNav(page)).toHaveCount(1);
        const testId = await mainNav(page).getAttribute('data-testid');
        expect(testId).toBe(width >= 1024 ? 'nav-rail' : 'tab-bar');
      });

      test('every navigation target is at least 44 by 44', async ({ page }) => {
        const targets = [
          ...(await mainNav(page).getByRole('link').all()),
          page.getByRole('link', { name: 'Notifications' }),
        ];
        expect(targets).toHaveLength(6);
        for (const target of targets) {
          const box = await target.boundingBox();
          expect(box?.width).toBeGreaterThanOrEqual(44);
          expect(box?.height).toBeGreaterThanOrEqual(44);
        }
      });

      test('the navigation has the u0 geometry', async ({ page }) => {
        const nav = mainNav(page);
        const navBox = (await nav.boundingBox())!;
        const plus = (await nav.getByRole('link', { name: 'Post a task' }).boundingBox())!;
        if (width >= 1024) {
          expect(navBox.width).toBe(96);
          expect(navBox.x).toBe(0);
          expect(navBox.height).toBe(heights[width]);
        } else {
          expect(navBox.height).toBe(72);
          expect(navBox.y + navBox.height).toBe(heights[width]);
          expect(navBox.width).toBe(width);
          expect(plus.y).toBeLessThan(navBox.y);
        }
        expect(plus.width).toBe(56);
        expect(plus.height).toBe(56);
      });

      if (width === 768) {
        test('content is centred at 600 px between 768 and 1023', async ({ page }) => {
          const main = (await page.getByRole('main').boundingBox())!;
          expect(main.width).toBe(600);
          expect(main.x).toBe((width - 600) / 2);
        });
      }

      test('the bell sits at the right end of the title row', async ({ page }) => {
        const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
        const bell = (await page.getByRole('link', { name: 'Notifications' }).boundingBox())!;
        const columnRight = width === 768 ? (width + 600) / 2 : width;
        expect(title.height).toBe(56);
        expect(bell.y + bell.height / 2).toBe(width >= 1024 ? 34 : 30);
        expect(bell.x + bell.width).toBe(columnRight - (width >= 1024 ? 24 : 8));
        expect(bell.x + bell.width).toBeLessThanOrEqual(title.x + title.width);
        expect(bell.y + bell.height).toBeLessThanOrEqual(title.y + title.height);
      });

      if (width >= 1024) {
        test('on Post a task the rail + shows the u3 current ring', async ({ page }) => {
          await openApp(page, '/post');
          const post = mainNav(page).getByRole('link', { name: 'Post a task' });
          await expect(post).toHaveAttribute('aria-current', 'page');
          const shadow = await post.evaluate((el) => getComputedStyle(el).boxShadow);
          expect(shadow).toContain(`${hexToRgb(u0Tokens['--card']![theme])} 0px 0px 0px 3px`);
          expect(shadow).toContain(`${hexToRgb(u0Tokens['--pri-soft']![theme])} 0px 0px 0px 6px`);
        });
      }

      test('the current section is marked and bold; the others are medium', async ({ page }) => {
        const links = await mainNav(page).getByRole('link').all();
        for (const link of links) {
          const name = (await link.getAttribute('aria-label')) ?? (await link.innerText());
          if (name === 'Post a task') continue;
          const weight = await link.evaluate((el) => getComputedStyle(el).fontWeight);
          if (name === 'Browse') {
            await expect(link).toHaveAttribute('aria-current', 'page');
            expect(weight).toBe('700');
          } else {
            await expect(link).not.toHaveAttribute('aria-current');
            expect(weight).toBe('500');
          }
        }
      });

      test('keyboard focus shows a 3 px ring in the focus colour', async ({ page }) => {
        // Below the rail width the third stop is Browse's area button; on desktop it is a rail link.
        const tags = width >= 1024 ? ['A', 'A', 'A'] : ['A', 'A', 'BUTTON'];
        for (let i = 0; i < 3; i++) {
          await page.keyboard.press('Tab');
          const ring = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement;
            const style = getComputedStyle(el);
            return {
              tag: el.tagName,
              style: style.outlineStyle,
              width: style.outlineWidth,
              color: style.outlineColor,
              offset: style.outlineOffset,
            };
          });
          expect(ring.tag).toBe(tags[i]);
          expect(ring.style).toBe('solid');
          expect(ring.width).toBe('3px');
          expect(ring.offset).toBe('2px');
          expect(ring.color).toBe(hexToRgb(u0Tokens['--focus']![theme]));
        }
      });

      test('each safe-area inset is applied exactly once', async ({ page }) => {
        const nav = mainNav(page);
        const main = page.getByRole('main');
        const expected: [Locator, string, string, number][] =
          width >= 1024
            ? [
                [nav, 'padding-left', 'safe-area-inset-left', 1],
                [nav, 'padding-top', 'safe-area-inset-top', 1],
                [main, 'padding-left', 'safe-area-inset-left', 0],
                [main, 'padding-right', 'safe-area-inset-right', 1],
              ]
            : [
                [nav, 'padding-left', 'safe-area-inset-left', 1],
                [nav, 'padding-right', 'safe-area-inset-right', 1],
                [nav, 'padding-bottom', 'safe-area-inset-bottom', 1],
                [main, 'padding-left', 'safe-area-inset-left', 1],
                [main, 'padding-right', 'safe-area-inset-right', 1],
              ];
        const skip = page.getByRole('link', { name: 'Skip to main content' });
        expected.push(
          [skip, 'left', 'safe-area-inset-left', 1],
          [skip, 'top', 'safe-area-inset-top', 1],
        );
        for (const [target, property, inset, count] of expected) {
          expect
            .soft(await insetDeclarers(target, property, inset), `${property} ${inset}`)
            .toBe(count);
        }
      });

      test('Plus Jakarta Sans is loaded and its tabular figures are equal width', async ({
        page,
      }) => {
        const font = await page.evaluate(() => {
          const probe = (text: string) => {
            const span = document.createElement('span');
            span.textContent = text;
            span.style.fontVariantNumeric = 'tabular-nums';
            span.style.fontSize = '28px';
            document.body.append(span);
            const w = span.getBoundingClientRect().width;
            span.remove();
            return w;
          };
          return {
            loaded: [...document.fonts].some(
              (face) =>
                face.family.includes('Plus Jakarta Sans Variable') && face.status === 'loaded',
            ),
            family: getComputedStyle(document.body).fontFamily,
            ones: probe('1111'),
            zeros: probe('0000'),
          };
        });
        expect(font.loaded).toBe(true);
        expect(font.family).toMatch(/^"?Plus Jakarta Sans Variable"?,/);
        expect(font.ones).toBeCloseTo(font.zeros, 1);
      });

      test('axe finds no WCAG 2.2 AA or best-practice violations', async ({ page }) => {
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
          .analyze();
        expect(results.violations).toEqual([]);
      });
    });
  }
}

test('the page has an icon that loads', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(href).toBe('/favicon.svg');
  const response = await request.get(href!);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/svg+xml');
});

test.describe('a Filipino-length title at 360 px', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  const sentence = 'Mga gawaing malapit sa inyong barangay ngayong araw';
  const longWord = 'Pinakamalapitnagawainsainyongbarangaynga';
  const cases = [
    ['100%', sentence, 'words'],
    ['200%', sentence, 'words'],
    ['200%', longWord, 'one 40-letter word'],
  ] as const;

  for (const [fontSize, title, kind] of cases) {
    test(`wraps ${kind} clear of the bell with text at ${fontSize}`, async ({ page }) => {
      await openApp(page);
      await page.evaluate(() => document.fonts.ready);
      const textRight = await page.evaluate(
        async ({ size, text }) => {
          document.documentElement.style.fontSize = size;
          const heading = document.querySelector('main h1')!;
          heading.textContent = text;
          await document.fonts.ready;
          const range = document.createRange();
          range.selectNodeContents(heading);
          return Math.max(...[...range.getClientRects()].map((rect) => rect.right));
        },
        { size: fontSize, text: title },
      );
      const bell = (await page.getByRole('link', { name: 'Notifications' }).boundingBox())!;
      expect(textRight).toBeLessThanOrEqual(bell.x);
    });
  }
});

test('the Filipino filters on My tasks stay in one row inside their pill at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => localStorage.setItem('bayanihan.language', 'fil'));
  await asUser(page, { language: 'fil' });
  await openApp(page, '/my-tasks');
  const last = page.getByRole('radio', { name: 'Kinansela' });
  const pill = (await last.locator('..').boundingBox())!;
  const box = (await last.boundingBox())!;
  expect(pill.height).toBe(52);
  expect(box.x + box.width).toBeLessThanOrEqual(pill.x + pill.width);
});

test.describe('tabs with text at 200%', () => {
  for (const width of [320, 360, 390])
    for (const language of ['en', 'fil'])
      for (const path of ['/', '/my-tasks', '/wallet', '/me'])
        test(`${width} px, ${language}, ${path}: labels whole and apart, no sideways scroll`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 760 });
          await page.addInitScript(
            (lng) => localStorage.setItem('bayanihan.language', lng),
            language,
          );
          await asUser(page, { language });
          await openApp(page, path);
          await expect(page.locator('html')).toHaveAttribute('lang', language);
          const loaded = {
            '/': page.getByRole('article').first(),
            '/my-tasks': page.getByRole('radio').last(),
            '/wallet': page.getByText('1,250').first(),
            '/me': page.getByText(/Dumaguete pilot/),
          }[path]!;
          await expect(loaded).toBeVisible();
          const tabs = await page.evaluate(async () => {
            document.documentElement.style.fontSize = '200%';
            await document.fonts.ready;
            return [...document.querySelectorAll('[data-testid="tab-bar"] a')].map((link) => {
              // The words themselves for a labelled tab, the circle for the +.
              const label = link.querySelector('span:last-child');
              const range = document.createRange();
              range.selectNodeContents(label ?? link);
              const { left, right } = (label ? range : link).getBoundingClientRect();
              const clipped = !!label && label.scrollHeight > label.clientHeight + 1;
              const { width, height } = link.getBoundingClientRect();
              return { name: link.textContent || '+', left, right, clipped, width, height };
            });
          });
          expect(tabs).toHaveLength(5);
          let edge = 0;
          for (const { name, left, right, clipped, width: wide, height } of tabs) {
            expect(Math.min(wide, height), `"${name}" is big enough to tap`).toBeGreaterThanOrEqual(
              44,
            );
            expect(left, `"${name}" starts after what is on its left`).toBeGreaterThanOrEqual(edge);
            expect(clipped, `"${name}" is cut off`).toBe(false);
            edge = right;
          }
          expect(edge, 'the last tab ends on the screen').toBeLessThanOrEqual(width);
          await noSideScroll(page);
          if (path !== '/') return;
          const card = page.getByRole('article').first();
          const thumb = (await card.locator('> span').boundingBox())!;
          const title = (await card.getByRole('heading').boundingBox())!;
          expect(thumb.x + thumb.width).toBeLessThanOrEqual(title.x);
        });
});

test('positioned content in main cannot cover the bell', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await openApp(page);
  await page.evaluate(() => {
    const cover = document.createElement('div');
    cover.style.cssText = 'position:relative;height:120px;margin-top:-56px;background:red';
    document.querySelector('main h1')!.after(cover);
  });
  const bell = (await page.getByRole('link', { name: 'Notifications' }).boundingBox())!;
  const onTop = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.getAttribute('aria-label'),
    [bell.x + bell.width / 2, bell.y + bell.height / 2],
  );
  expect(onTop).toBe('Notifications');
});
