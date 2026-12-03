import { expect, test, type Locator, type Page } from './support/test';
import { answer, api, asUser, cors, noSideScroll, tier0 } from './support/screens';
import { stubUser } from './support/stub-api';

async function tabTo(page: Page, target: Locator, max = 25) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

const consentPending = {
  ...tier0,
  post_blocked_reason: 'consent_required',
  consent: {
    required: true,
    terms_version: '2026-12-01',
    privacy_version: '2026-12-01',
    accepted_at: null,
  },
};
const barangays = ['Bagacay', 'Calindagan', 'Piapi'].map((name) => ({
  key: name.toLowerCase(),
  name,
}));
const categories = [
  ['laundry', 'Laundry'],
  ['gardening', 'Gardening'],
].map(([key, label]) => ({ key, label, icon: 'x' }));

test.describe('signed out, keyboard only', () => {
  test.use({ signedIn: false, viewport: { width: 360, height: 760 } });

  test('Welcome, phone and code are done with the keyboard alone', async ({ page }) => {
    await answer(page, 'POST', '/auth/otp/request', 202, {
      data: { expires_in: 300, resend_in: 60 },
    });
    await answer(page, 'POST', '/auth/otp/verify', 200, {
      data: { is_new: false, csrf_token: 'after', user: stubUser },
    });
    await page.goto('/welcome');
    await expect(page.getByRole('button', { name: 'Continue with phone number' })).toBeVisible();

    const focused = () =>
      page.evaluate(
        () =>
          (document.activeElement as HTMLElement).innerText ||
          document.activeElement?.getAttribute('aria-label'),
      );
    for (let i = 0; i < 6 && (await focused()) !== 'Continue with phone number'; i++) {
      await page.keyboard.press('Tab');
    }
    expect(await focused()).toBe('Continue with phone number');
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { level: 1, name: 'What is your mobile number?' }),
    ).toBeFocused();

    const phone = page.getByRole('textbox', { name: 'Mobile number' });
    for (let i = 0; i < 4 && !(await phone.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(phone).toBeFocused();
    await page.keyboard.type('9175550123');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Enter the code' })).toBeFocused();

    const code = page.getByRole('textbox', { name: 'Code' });
    for (let i = 0; i < 6 && !(await code.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(code).toBeFocused();
    await page.keyboard.type('482913');
    await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeFocused();
  });
});

test.describe('signed in, keyboard only', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  test('Before you start is agreed to with the keyboard alone', async ({ page }) => {
    await asUser(page, consentPending);
    await answer(page, 'POST', '/me/consents', 200, {
      data: { ...consentPending, post_blocked_reason: 'tier_too_low', consent: stubUser.consent },
    });
    await page.goto('/start');
    const agree = page.getByRole('button', { name: 'I agree and continue' });
    await expect(agree).toBeVisible();
    await tabTo(page, agree);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'You are signed in' })).toBeVisible();
  });

  test('profile, barangay sheet and skills are finished with the keyboard alone', async ({
    page,
  }) => {
    await asUser(page, tier0);
    await answer(page, 'GET', '/barangays', 200, { data: barangays });
    await answer(page, 'GET', '/categories', 200, { data: categories });
    await answer(page, 'PUT', '/me/skills', 200, { data: { ...stubUser, skills: ['laundry'] } });
    let saves = 0;
    await page.route(`${api}/me`, (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      saves++;
      const chosen = { ...stubUser, ...tier0, barangay: { key: 'calindagan', name: 'Calindagan' } };
      return route.fulfill({
        headers: cors,
        json: {
          data:
            saves === 1
              ? { ...chosen, missing: ['display_name', 'photo', 'bio'] }
              : { ...stubUser, barangay: chosen.barangay },
        },
      });
    });
    await page.goto('/profile');
    const name = page.getByRole('textbox', { name: 'Your name' });
    await expect(name).toBeVisible();
    await tabTo(page, name);
    await page.keyboard.type('Lea Mendoza');

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /Barangay/ })).toBeFocused();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Your barangay' });
    const search = sheet.getByRole('searchbox');
    await tabTo(page, search);
    await page.keyboard.type('Calin');
    const option = sheet.getByRole('button', { name: 'Calindagan' });
    await tabTo(page, option);
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: /Barangay/ })).toBeFocused();

    const bio = page.getByRole('textbox', { name: 'Short bio' });
    await page.keyboard.press('Tab');
    await expect(bio).toBeFocused();
    await page.keyboard.type('Laundry and errands near Calindagan.');
    const save = page.getByRole('button', { name: 'Save profile' });
    await tabTo(page, save);
    await page.keyboard.press('Enter');

    await expect(
      page.getByRole('heading', { level: 1, name: 'You can now post and apply' }),
    ).toBeVisible();
    const laundry = page.getByRole('button', { name: 'Laundry' });
    await tabTo(page, laundry);
    await page.keyboard.press('Space');
    await expect(laundry).toHaveAttribute('aria-pressed', 'true');
    await tabTo(page, page.getByRole('button', { name: 'Save and start browsing' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeVisible();
  });

  test('the ID consent is ticked and Take ID photo pressed with the keyboard alone', async ({
    page,
  }) => {
    await page.goto('/verify');
    const tick = page.getByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo/ });
    await expect(tick).toBeVisible();
    await tabTo(page, tick);
    await page.keyboard.press('Space');
    await expect(tick).toBeChecked();
    await tabTo(page, page.getByRole('button', { name: 'Take ID photo' }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/verify\/photos$/);
  });

  test('a welcome-back sheet is read and closed with the keyboard alone', async ({ page }) => {
    await asUser(page, {
      tier: 2,
      reverify_required: true,
      post_blocked_reason: 'reverify_required',
    });
    await page.goto('/');
    const sheet = page.getByRole('dialog', { name: 'Welcome back, Maria' });
    await expect(sheet).toBeVisible();
    await tabTo(page, sheet.getByRole('button', { name: 'Later' }), 4);
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });
});

test.describe('text at 200 %', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  const screens: [string, string, boolean, string][] = [
    ['/welcome', 'Continue with phone number', false, 'button'],
    ['/sign-in', 'Send code', false, 'button'],
    ['/start', 'I agree and continue', true, 'button'],
    ['/profile', 'Save profile', true, 'button'],
    ['/verify', 'Take ID photo', true, 'button'],
    ['/profile/done', 'Start browsing', true, 'button'],
    ['/me', 'Verify my ID', true, 'link'],
  ];

  for (const [path, action, signedIn, role] of screens) {
    test(`${path} wraps without sideways scrolling and keeps its main action`, async ({ page }) => {
      if (!signedIn)
        await answer(page, 'GET', '/me', 401, {
          message: 'Unauthenticated.',
          code: 'UNAUTHENTICATED',
          errors: {},
        });
      if (path === '/start') await asUser(page, consentPending);
      if (path === '/profile/done')
        await answer(page, 'GET', '/categories', 200, { data: categories });
      if (path === '/profile') await asUser(page, tier0);
      await page.goto(path);
      const target = page.getByRole(role as 'button' | 'link', { name: action });
      await expect(target).toBeVisible();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await noSideScroll(page);
      await target.scrollIntoViewIfNeeded();
      await expect(target).toBeInViewport();
    });
  }
});

test.describe('sheets with text at 200 %', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  async function bigText(page: Page) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
  }

  test('the barangay sheet wraps and its list and search stay reachable', async ({ page }) => {
    await asUser(page, tier0);
    await answer(page, 'GET', '/barangays', 200, { data: barangays });
    await page.goto('/profile');
    await bigText(page);
    await page.getByRole('button', { name: /Barangay/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Your barangay' });
    await expect(sheet.getByRole('searchbox')).toBeInViewport();
    await noSideScroll(page);
    const last = sheet.getByRole('button', { name: 'Piapi' });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });

  test('the welcome-back sheet wraps and keeps both actions', async ({ page }) => {
    await asUser(page, {
      tier: 2,
      reverify_required: true,
      post_blocked_reason: 'reverify_required',
    });
    await page.goto('/');
    await bigText(page);
    const sheet = page.getByRole('dialog', { name: 'Welcome back, Maria' });
    await expect(sheet).toBeVisible();
    await noSideScroll(page);
    for (const action of [
      sheet.getByRole('link', { name: 'Verify my ID' }),
      sheet.getByRole('button', { name: 'Later' }),
    ]) {
      await action.scrollIntoViewIfNeeded();
      await expect(action).toBeInViewport();
    }
  });
});
