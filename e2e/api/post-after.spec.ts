import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { openReview } from '../support/api/draft';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { addModerationWord, fundWallet } from '../support/api/tasks';

test.beforeAll(() => resetRateLimits());

test('a post with two photos stores both, and only the poster gets the exact spot', async ({
  context,
  page,
}) => {
  const local = phone(18, 1);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session, {}, 2);
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/api/v1/tasks'),
  );
  await page.getByRole('button', { name: 'Post task · hold 400 pts' }).click();
  const ulid = ((await (await created).json()) as { data: { ulid: string } }).data.ulid;
  await expect(page.getByRole('heading', { name: 'Your task is live' })).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Photos sent.' })).toBeAttached();
  const list = page.getByRole('list', { name: 'Photos' });
  await expect(list.getByRole('listitem')).toHaveText(['Photo 1Added', 'Photo 2Added']);

  const own = (await (await session.api.get(`tasks/${ulid}`)).json()) as {
    data: { photos: unknown[]; location?: { landmark: string } };
  };
  expect(own.data.photos).toHaveLength(2);
  expect(own.data.location?.landmark).toBe('Green gate across the chapel');

  const other = phone(18, 2);
  createCompleteUser(other);
  const neighbor = await signInByRequest(other);
  const seen = (await (await neighbor.api.get(`tasks/${ulid}`)).json()) as {
    data: Record<string, unknown>;
  };
  expect(seen.data).not.toHaveProperty('location');
  expect(JSON.stringify(seen.data)).not.toContain('Green gate');

  await page.getByRole('link', { name: 'See my task' }).click();
  await expect(page.getByText('Green gate across the chapel')).toBeVisible();
  await expect(
    page.getByText('Only you and the neighbor who gets the job see this.'),
  ).toBeVisible();
  await session.api.dispose();
  await neighbor.api.dispose();
});

test('a review word holds the post, and the screen says it is being checked', async ({
  context,
  page,
}) => {
  const word = 'quibblenook';
  addModerationWord(word, 'review');
  const local = phone(18, 3);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session, {
    description: `One-storey house, about 12 m of gutter, ${word} on the side.`,
  });
  await page.getByRole('button', { name: 'Post task · hold 400 pts' }).click();
  await expect(page.getByRole('heading', { name: 'Posted · we’re checking it' })).toBeVisible();
  await expect(page.getByText(/needs a quick look by our team/)).toBeVisible();
  await session.api.dispose();
});
