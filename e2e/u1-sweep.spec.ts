import { expect, test } from './support/test';
import { answer, asUser, noSideScroll, tier0 } from './support/screens';
import { stubUser } from './support/stub-api';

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

test.describe('text at 200 %', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  const screens: [string, string, boolean, string][] = [
    ['/welcome', 'Continue with phone number', false, 'button'],
    ['/sign-in', 'Send code', false, 'button'],
    ['/start', 'I agree and continue', true, 'button'],
    ['/profile', 'Save profile', true, 'button'],
    ['/verify', 'Take ID photo', true, 'button'],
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
      if (path === '/start') {
        await asUser(page, {
          ...tier0,
          post_blocked_reason: 'consent_required',
          consent: {
            required: true,
            terms_version: '2026-12-01',
            privacy_version: '2026-12-01',
            accepted_at: null,
          },
        });
      }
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
