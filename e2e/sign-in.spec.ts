import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';

test.use({ signedIn: false });

const api = 'http://localhost:8000/api/v1';
const frames = [
  { width: 360, height: 760 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(results.violations).toEqual([]);
}

function answerCodeRequest(page: Page, status: number, body: object, headers = {}) {
  return page.route(`${api}/auth/otp/request`, (route) =>
    route.fulfill({
      status,
      json: body,
      headers: {
        'Access-Control-Allow-Origin': 'http://localhost:4173',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Expose-Headers': 'Retry-After',
        ...headers,
      },
    }),
  );
}

async function sendNumber(page: Page, number: string) {
  await page.goto('/sign-in');
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(number);
  await page.getByRole('button', { name: 'Send code' }).click();
}

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `test-results/shots/u1-${name}.png` });
}

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const tag = `${width}-${theme}`;

      test('Welcome, English and Filipino', async ({ page }) => {
        await page.goto('/welcome');
        await expect(
          page.getByRole('button', { name: 'Continue with phone number' }),
        ).toBeEnabled();
        await axe(page);
        await shot(page, `welcome-${tag}`);
        await page.getByRole('radio', { name: 'Filipino' }).click();
        await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
        await expect(
          page.getByRole('button', { name: 'Magpatuloy gamit ang numero' }),
        ).toBeVisible();
        await axe(page);
        await shot(page, `welcome-fil-${tag}`);
      });

      test('Welcome offline', async ({ page, context }) => {
        await page.goto('/welcome');
        await expect(
          page.getByRole('button', { name: 'Continue with phone number' }),
        ).toBeEnabled();
        await context.setOffline(true);
        await expect(page.getByText('Signing in needs a connection.')).toBeVisible();
        await expect(
          page.getByRole('button', { name: 'Continue with phone number' }),
        ).toBeDisabled();
        await axe(page);
        await shot(page, `welcome-offline-${tag}`);
      });

      test('Phone default, refused number, too many codes and server error', async ({ page }) => {
        await page.goto('/sign-in');
        await page.getByRole('textbox', { name: 'Mobile number' }).fill('9175550123');
        await axe(page);
        await shot(page, `phone-${tag}`);

        await answerCodeRequest(page, 422, {
          message: 'Enter a Philippine mobile number, e.g. 09XXXXXXXXX.',
          code: 'VALIDATION_FAILED',
          errors: { phone: ['Enter a Philippine mobile number, e.g. 09XXXXXXXXX.'] },
        });
        await sendNumber(page, '8175550123');
        await expect(
          page.getByText('Enter a Philippine mobile number, e.g. 09XXXXXXXXX.'),
        ).toBeVisible();
        await axe(page);
        await shot(page, `phone-422-${tag}`);

        await page.unroute(`${api}/auth/otp/request`);
        await answerCodeRequest(
          page,
          429,
          {
            message: 'Too many requests.',
            code: 'TOO_MANY_REQUESTS',
            errors: { retry_after: 2530 },
          },
          { 'Retry-After': '2530' },
        );
        await sendNumber(page, '9175550123');
        await expect(page.locator('[data-countdown]')).toContainText('You can ask again in 42:');
        await expect(page.getByRole('button', { name: 'Send code' })).toBeDisabled();
        await axe(page);
        await shot(page, `phone-429-${tag}`);

        await page.unroute(`${api}/auth/otp/request`);
        await answerCodeRequest(page, 500, { message: 'Server Error' });
        await sendNumber(page, '9175550123');
        await expect(page.getByRole('alert')).toContainText('We could not send the code.');
        await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
        await axe(page);
        await shot(page, `phone-500-${tag}`);
      });

      test('Code: waiting to resend, wrong code, locked and closed account', async ({ page }) => {
        await answerCodeRequest(page, 202, { data: { expires_in: 300, resend_in: 60 } });
        let verify = {
          status: 422,
          body: {
            message: 'That code is not right.',
            code: 'OTP_INVALID',
            errors: { attempts_left: 3 },
          } as object,
        };
        await page.route(`${api}/auth/otp/verify`, (route) =>
          route.fulfill({
            status: verify.status,
            json: verify.body,
            headers: {
              'Access-Control-Allow-Origin': 'http://localhost:4173',
              'Access-Control-Allow-Credentials': 'true',
            },
          }),
        );
        await sendNumber(page, '9175550123');
        await expect(page.getByRole('heading', { level: 1, name: 'Enter the code' })).toBeVisible();
        await expect(page.getByText(/Resend in/)).toBeVisible();
        await axe(page);
        await shot(page, `code-${tag}`);

        const field = page.getByRole('textbox', { name: 'Code' });
        await field.fill('482931');
        await expect(page.getByText('That code is not right. 3 tries left.')).toBeVisible();
        await axe(page);
        await shot(page, `code-wrong-${tag}`);

        verify = {
          status: 429,
          body: {
            message: 'Too many wrong codes. Request a new one.',
            code: 'OTP_LOCKED',
            errors: { retry_after: 240 },
          },
        };
        await field.fill('111111');
        await expect(page.getByRole('alert')).toContainText('Too many wrong codes.');
        await axe(page);
        await shot(page, `code-locked-${tag}`);

        verify = {
          status: 403,
          body: { message: 'This account is closed.', code: 'ACCOUNT_CLOSED', errors: {} },
        };
        await page.getByRole('button', { name: 'Send a new code' }).click();
        await expect(page.getByText('We sent a new code.')).toBeVisible();
        await field.fill('222222');
        await expect(
          page.getByRole('heading', { level: 1, name: 'This account is closed' }),
        ).toBeVisible();
        await axe(page);
        await shot(page, `code-closed-${tag}`);
      });

      test('Phone offline and signed out', async ({ page, context }) => {
        await page.goto('/sign-in?expired=1');
        await expect(page.getByText('Sign in again to continue.')).toBeVisible();
        await expect(page.getByRole('textbox', { name: 'Mobile number' })).toBeVisible();
        await axe(page);
        await shot(page, `expired-${tag}`);
        await context.setOffline(true);
        await expect(
          page.getByText('Connect to mobile data or Wi-Fi to get your code.'),
        ).toBeVisible();
        await expect(page.getByRole('button', { name: 'Send code' })).toBeDisabled();
        await axe(page);
        await shot(page, `phone-offline-${tag}`);
      });
    });
  }
}

test('every target on the sign-in screens is at least 44 by 44', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await answerCodeRequest(page, 202, { data: { expires_in: 300, resend_in: 60 } });
  const screens: [string, () => Promise<unknown>][] = [
    ['/welcome', () => page.goto('/welcome')],
    ['/sign-in', () => page.goto('/sign-in')],
    ['/sign-in/code', () => sendNumber(page, '9175550123')],
  ];
  for (const [path, open] of screens) {
    await open();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator('main h1')).toBeAttached();
    for (const target of await page.locator('main a, main button, main [role="radio"]').all()) {
      if (!(await target.isVisible())) continue;
      const box = (await target.boundingBox())!;
      expect(box.height, `${path}: ${await target.innerText()}`).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  }
});
