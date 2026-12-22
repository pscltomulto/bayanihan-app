import { feed, myTask, profile } from './fixtures/tasks';
import { api, cors, noSideScroll } from './support/screens';
import { stubUser } from './support/stub-api';
import { expect, test, type Page } from './support/test';

// Every main screen in Filipino at 360 px: no side scroll, no string missing from the Filipino
// dictionary (the test build records misses instead of falling back), and the page marked Filipino.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const filipinoUser = { ...stubUser, language: 'fil' };
const emptyPage = { data: [], meta: { next_cursor: null, per_page: 20 } };
const notices = [
  {
    id: 'n1',
    kind: 'accepted',
    title: 'You got the task',
    body: 'You were picked for "Linis ng bakuran sa Calindagan".',
    task_ulid: feed[0]!.ulid,
    reason: null,
    standing: null,
    read_at: null,
    created_at: ago(5),
  },
  {
    id: 'n2',
    kind: 'standing_lowered',
    title: 'Standing lowered',
    body: 'Your standing went down by 10 after you dropped out of a task.',
    task_ulid: null,
    reason: 'worker_dropout',
    standing: 90,
    read_at: ago(60),
    created_at: ago(1_500),
  },
];

async function inFilipino(page: Page) {
  await page.addInitScript(() => localStorage.setItem('bayanihan.language', 'fil'));
  await page.route(`${api}/**`, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const json = (body: unknown) => route.fulfill({ json: body, headers: cors });
    if (request.method() !== 'GET') return route.fallback();
    if (path === '/me') return json({ data: filipinoUser });
    if (path === '/me/notifications') {
      return json({ data: notices, meta: { next_cursor: null, per_page: 20, unread_count: 1 } });
    }
    if (['/wallet/history', '/me/tasks', '/me/applications'].includes(path)) return json(emptyPage);
    return route.fallback();
  });
}

// Longer Filipino words must wrap, not spill out of their box: text reaching past the edge of a box
// that is not a scroller is named here. Bigger touch areas around icons are not text and pass.
function overflowing(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((element) => {
        const style = getComputedStyle(element);
        if (['auto', 'scroll'].includes(style.overflowX) || element.clientWidth <= 1) return false;
        if (element.scrollWidth <= element.clientWidth + 1) return false;
        const box = element.getBoundingClientRect();
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const text = range.getBoundingClientRect();
          if (text.width > 0 && (text.right > box.right + 1 || text.left < box.left - 1))
            return true;
        }
        return false;
      })
      .map(
        (element) =>
          `${element.tagName.toLowerCase()}: ${element.textContent?.trim().slice(0, 40)}`,
      ),
  );
}

async function check(page: Page, name: string) {
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'May nangyaring mali' })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('fil');
  expect(
    await page.evaluate(() => (window as { __i18nMisses?: string[] }).__i18nMisses ?? []),
  ).toEqual([]);
  await noSideScroll(page);
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `test-results/shots/fil-${name}.png`, fullPage: true });
}

const signedIn = [
  '/',
  '/my-tasks',
  '/my-tasks?tab=applied',
  '/post',
  '/wallet',
  '/wallet/history',
  '/wallet/add',
  '/me',
  '/me/edit',
  '/me/standing',
  '/me/devices',
  '/me/notifications',
  '/me/help',
  '/notifications',
  '/tiers',
  '/verify',
  `/tasks/${feed[0]!.ulid}`,
  `/tasks/${feed[0]!.ulid}/apply`,
  `/tasks/${myTask.ulid}/applicants`,
  `/users/${profile.ulid}`,
  '/no-such-page',
];

test.use({ viewport: { width: 360, height: 760 } });

test.describe('signed in, Filipino, 360 px', () => {
  for (const path of signedIn) {
    test(`${path} is Filipino, complete and fits`, async ({ page }) => {
      await inFilipino(page);
      await page.goto(path);
      await check(page, path.replace(/\W+/g, '-'));
    });
  }

  test('notice headings are Filipino; the line the API wrote is marked English', async ({
    page,
  }) => {
    await inFilipino(page);
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    await expect(page.getByText('Napili ka')).toBeVisible();
    const body = page.getByText('You were picked for "Linis ng bakuran sa Calindagan".');
    await expect(body).toHaveAttribute('lang', 'en');
    await check(page, 'notices');
  });
});

test.describe('signed out, Filipino, 360 px', () => {
  test.use({ signedIn: false });

  for (const path of ['/welcome', '/sign-in']) {
    test(`${path} is Filipino, complete and fits`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('bayanihan.language', 'fil'));
      await page.goto(path);
      await check(page, `out${path.replace(/\W+/g, '-')}`);
    });
  }
});
