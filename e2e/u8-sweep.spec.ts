import { en } from '../src/i18n/en';
import { fil } from '../src/i18n/fil';
import { feed, profile } from './fixtures/tasks';
import { api, axe, cors, frames, noSideScroll } from './support/screens';
import { stubUser } from './support/stub-api';
import { expect, test, type Locator, type Page } from './support/test';

// Every U8 screen and sheet at 360, 768 and 1280 px, light and dark, in English and Filipino:
// axe, no side scroll, no Filipino string missing, and a review shot.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const notice = (id: string, kind: string, title: string, body: string, minutes: number) => ({
  id,
  kind,
  title,
  body,
  task_ulid: kind === 'accepted' ? feed[0]!.ulid : null,
  reason: kind === 'standing_lowered' ? 'worker_dropout' : null,
  standing: kind === 'standing_lowered' ? 90 : null,
  read_at: minutes > 600 ? ago(minutes - 5) : null,
  created_at: ago(minutes),
});
const notices = [
  notice('n1', 'accepted', 'You got the task', 'You were picked for "Linis ng bakuran".', 5),
  notice(
    'n2',
    'new_sign_in',
    'New sign-in',
    'Your account was just signed in on a new device. Device: "Redmi Note 12"',
    40,
  ),
  notice(
    'n3',
    'account_warning',
    'A note from our team',
    'Please keep chat about the task. Asking for a phone number before the pick isn’t allowed.',
    90,
  ),
  notice(
    'n4',
    'standing_lowered',
    'Standing lowered',
    'You dropped out of a task after being picked. Your standing is now 90 of 100.',
    1_500,
  ),
];

const ownProfile = { ...profile, ulid: stubUser.ulid, display_name: 'Maria S.' };

async function stub(page: Page, language: 'en' | 'fil') {
  await page.addInitScript((lng) => localStorage.setItem('bayanihan.language', lng), language);
  await page.route(`${api}/**`, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (request.method() !== 'GET') return route.fallback();
    const json = (body: unknown) => route.fulfill({ json: body, headers: cors });
    if (path === '/me') return json({ data: { ...stubUser, language } });
    if (path === `/users/${stubUser.ulid}`) return json({ data: ownProfile });
    if (path === '/me/notifications') {
      return json({ data: notices, meta: { next_cursor: null, per_page: 20, unread_count: 3 } });
    }
    return route.fallback();
  });
}

test.describe.configure({ timeout: 120_000 });

for (const language of ['en', 'fil'] as const) {
  const d = language === 'fil' ? fil : en;
  for (const { width, height } of frames) {
    for (const theme of ['light', 'dark'] as const) {
      test.describe(`${language}, ${width} px, ${theme}`, () => {
        test.use({ viewport: { width, height }, colorScheme: theme });
        const name = (screen: string) => `${screen}-${language}-${width}-${theme}`;

        async function check(page: Page, screen: string) {
          await page.evaluate(() => document.fonts.ready);
          expect(await page.evaluate(() => document.documentElement.lang)).toBe(language);
          expect(
            await page.evaluate(() => (window as { __i18nMisses?: string[] }).__i18nMisses ?? []),
          ).toEqual([]);
          await noSideScroll(page);
          await axe(page);
          await page.screenshot({ path: `test-results/shots/u8-${name(screen)}.png` });
        }

        test('Me, its sheets and dialogs, and the pages it opens pass axe', async ({ page }) => {
          await stub(page, language);
          await page.goto('/me');
          const signOut = page.getByRole('button', { name: d.meHub.signOut, exact: true });
          await expect(signOut).toBeVisible();
          await check(page, 'me');

          await page.getByRole('button', { name: new RegExp(d.meHub.language) }).click();
          await expect(page.getByRole('dialog', { name: d.languageSheet.title })).toBeVisible();
          await check(page, 'language');
          await page.keyboard.press('Escape');

          await signOut.click();
          await expect(page.getByRole('alertdialog', { name: d.signOut.title })).toBeVisible();
          await check(page, 'sign-out');
          await page.keyboard.press('Escape');

          await page.getByRole('button', { name: d.meHub.close }).click();
          await expect(page.getByRole('dialog', { name: d.closing.title })).toBeVisible();
          await check(page, 'closing');
          await page.keyboard.press('Escape');

          for (const [path, title] of [
            ['/me/edit', d.shell.titles.editProfile],
            ['/me/standing', d.shell.titles.standing],
            ['/me/devices', d.shell.titles.devices],
            ['/me/notifications', d.shell.titles.pushSettings],
            ['/me/help', d.shell.titles.help],
            [`/users/${stubUser.ulid}`, d.editProfile.ownTitle],
          ] as const) {
            await page.goto(path);
            await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
            await check(page, path.replace(/\W+/g, '-').replace(/-01\w+$/, '-own'));
          }

          await page.goto('/me/devices');
          await page.getByRole('button', { name: d.devices.everywhere }).click();
          await expect(page.getByRole('alertdialog')).toBeVisible();
          await check(page, 'everywhere');
        });

        test('the bell, the list and both notice sheets pass axe', async ({ page }) => {
          await stub(page, language);
          await page.goto('/notifications');
          await expect(page.getByText(notices[0]!.body)).toBeVisible();
          await check(page, 'notifications');

          await page.getByText(notices[1]!.body).click();
          await expect(page.getByRole('dialog', { name: d.notice.kind.new_sign_in })).toBeVisible();
          await check(page, 'new-sign-in');
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toHaveCount(0);

          await page.getByText(notices[2]!.body).click();
          await expect(page.getByRole('dialog')).toContainText(notices[2]!.body);
          await check(page, 'warning');
        });
      });
    }
  }
}

test.describe('keyboard walk, 360 px', () => {
  test.use({ viewport: { width: 360, height: 760 } });
  const focused = (page: Page) =>
    page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      return element.getAttribute('aria-label') ?? element.innerText.trim();
    });
  async function tabTo(page: Page, name: RegExp, max = 60) {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      if (name.test(await focused(page))) return;
    }
    throw new Error(`Tab never reached ${String(name)}`);
  }

  test('Me, Language, Filipino and Save: the app turns Filipino and focus comes back', async ({
    page,
  }) => {
    await stub(page, 'en');
    await page.route(`${api}/me`, (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ json: { data: { ...stubUser, language: 'fil' } }, headers: cors })
        : route.fallback(),
    );
    await page.goto('/me');
    await expect(page.getByRole('button', { name: en.meHub.signOut, exact: true })).toBeVisible();
    await tabTo(page, /^Language/);
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: en.languageSheet.title });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radio', { name: 'English' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(sheet.getByRole('radio', { name: 'Filipino' })).toBeFocused();
    await page.keyboard.press('Space');
    await tabTo(page, /^Save$/, 5);
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByText(fil.languageSheet.saved_fil)).toBeVisible();
    await expect.poll(() => focused(page)).toMatch(new RegExp(`^${fil.meHub.language}`));
  });

  test('the bell, a notice and its task, by keyboard alone', async ({ page }) => {
    await stub(page, 'en');
    await page.goto('/me');
    await expect(page.getByRole('button', { name: en.meHub.signOut, exact: true })).toBeVisible();
    await tabTo(page, /^Notifications, 3 unread$/);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/notifications$/);
    await tabTo(page, /You were picked for/);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/tasks/${feed[0]!.ulid}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('Sign out everywhere: the dialog takes focus, Escape returns it to the button', async ({
    page,
  }) => {
    await stub(page, 'en');
    await page.goto('/me/devices');
    await tabTo(page, /^Sign out everywhere$/);
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('alertdialog', { name: en.devices.everywhereTitle });
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role=alertdialog]')))
      .toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect.poll(() => focused(page)).toBe('Sign out everywhere');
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

  for (const language of ['en', 'fil'] as const) {
    const d = language === 'fil' ? fil : en;
    test(`${language}: Me, Edit profile, Standing, Devices and the list wrap and keep their actions`, async ({
      page,
    }) => {
      await stub(page, language);
      await page.goto('/me');
      await bigText(page, page.getByRole('button', { name: d.meHub.signOut, exact: true }));
      await page.goto('/me/edit');
      await bigText(page, page.getByRole('button', { name: d.editProfile.save }));
      await page.goto('/me/standing');
      await expect(page.getByRole('meter')).toBeVisible();
      await bigText(page, page.getByRole('meter'));
      await page.goto('/me/devices');
      await bigText(page, page.getByRole('button', { name: d.devices.everywhere }));
      await page.goto('/notifications');
      await bigText(page, page.getByText(notices[3]!.body));
    });
  }
});
