import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet } from '../support/api/tasks';

test.beforeAll(() => resetRateLimits());

type Session = Awaited<ReturnType<typeof signInByRequest>>;

async function atStep3(context: BrowserContext, page: Page, session: Session) {
  const me = (await (await session.api.get('me')).json()) as { data: { ulid: string } };
  await context.addCookies((await session.api.storageState()).cookies);
  await page.goto('/');
  const later = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  await page.evaluate(
    ({ user, deadline }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('bayanihan', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('drafts');
        open.onsuccess = () => {
          const tx = open.result.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').put(
            {
              user,
              step: 3,
              savedAt: Date.now(),
              category: 'repairs',
              title: 'Clean the roof gutter before the rains',
              description: 'One-storey house, about 12 m of gutter along the front.',
              photos: [],
              spot: null,
              landmark: '',
              address: '',
              deadline,
              points: null,
              proof: true,
              key: null,
              attempt: 'none',
            },
            `draft:${user}`,
          );
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(new Error('seed failed'));
        };
      }),
    { user: me.data.ulid, deadline: `${later}T17:00` },
  );
  await page.goto('/post');
  await page
    .getByRole('dialog', { name: 'Continue your task?' })
    .getByRole('button', { name: 'Continue' })
    .click();
  await expect(page.getByRole('heading', { name: 'Step 3 of 3 · When and points' })).toBeVisible();
}

test('a funded tier-1 account sees the real quote numbers in the fee box', async ({
  context,
  page,
}) => {
  const local = phone(16, 1);
  createCompleteUser(local);
  fundWallet(local, 1250);
  const session = await signInByRequest(local);
  await atStep3(context, page, session);

  const quoted = page.waitForResponse((r) => r.url().includes('/tasks/quote?points=400'));
  await page.getByRole('textbox', { name: 'Your offer' }).fill('400');
  const real = (
    (await (await quoted).json()) as {
      data: { fee: number; worker_receives: number; max_points: number };
    }
  ).data;
  const box = page.getByRole('list', { name: 'What the offer pays' });
  await expect(box).toContainText('Points held now400 pts · ₱400');
  await expect(box).toContainText(`Fee when done (5%, min ₱10)${real.fee} pts`);
  await expect(box).toContainText(`Your neighbor receives${real.worker_receives} pts`);
  expect(real.fee + real.worker_receives).toBe(400);
  await expect(
    page.getByText(
      `50 to ${real.max_points.toLocaleString('en-US')} pts for your account · 1,250 pts available`,
    ),
  ).toBeVisible();
  await session.api.dispose();
});

test('a tier-1 offer of 1,500 shows the real tier limit', async ({ context, page }) => {
  const local = phone(16, 2);
  createCompleteUser(local);
  fundWallet(local, 2000);
  const session = await signInByRequest(local);
  await atStep3(context, page, session);
  const quoted = page.waitForResponse((r) => r.url().includes('/tasks/quote?points=1500'));
  await page.getByRole('textbox', { name: 'Your offer' }).fill('1500');
  const { max_points } = ((await (await quoted).json()) as { data: { max_points: number } }).data;
  expect(max_points).toBeLessThan(1500);
  await expect(
    page.getByText(
      `Your account can offer up to ${max_points.toLocaleString('en-US')} pts per task.`,
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Verify your ID' })).toBeVisible();
  await session.api.dispose();
});

test('an unfunded account sees the shortfall from its real balance', async ({ context, page }) => {
  const local = phone(16, 3);
  createCompleteUser(local);
  fundWallet(local, 250);
  const session = await signInByRequest(local);
  await atStep3(context, page, session);
  await page.getByRole('textbox', { name: 'Your offer' }).fill('400');
  await expect(page.getByText('You need 150 more pts.')).toBeVisible();
  const add = page.getByRole('link', { name: 'Add 150 pts' });
  await expect(add).toHaveAttribute('href', '/wallet?add=150');
  await add.click();
  await expect(
    page.getByRole('heading', { name: /Add points|Adding points isn’t open yet/ }),
  ).toBeVisible();
  await session.api.dispose();
});

test('request only: the 61st quote in a minute is a real 429', async () => {
  const local = phone(16, 4);
  createCompleteUser(local);
  const session = await signInByRequest(local);
  const statuses: number[] = [];
  for (let n = 0; n < 61; n++) {
    statuses.push((await session.api.get(`tasks/quote?points=${100 + n}`)).status());
  }
  expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true);
  expect(statuses[60]).toBe(429);
  await session.api.dispose();
  resetRateLimits();
});
