import { expect, type BrowserContext, type Page } from '@playwright/test';
import type { signInByRequest } from './sign-in';

type Session = Awaited<ReturnType<typeof signInByRequest>>;

export const dayAfterTomorrow = () =>
  new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

// The draft the form would have saved, written straight to the phone's IndexedDB, then opened.
export async function openDraft(
  context: BrowserContext,
  page: Page,
  session: Session,
  patch: Record<string, unknown>,
) {
  const me = (await (await session.api.get('me')).json()) as { data: { ulid: string } };
  await context.addCookies((await session.api.storageState()).cookies);
  await page.goto('/');
  const draft = {
    user: me.data.ulid,
    step: 'review',
    savedAt: Date.now(),
    category: 'repairs',
    title: 'Clean the roof gutter before the rains',
    description: 'One-storey house, about 12 m of gutter along the front.',
    photos: [],
    spot: { lat: 9.3068, lng: 123.3054, accuracy: 30, at: Date.now() },
    landmark: 'Green gate across the chapel',
    address: '',
    deadline: `${dayAfterTomorrow()}T17:00`,
    points: 400,
    proof: true,
    key: null,
    attempt: 'none',
    ...patch,
  };
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('bayanihan', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('drafts');
        open.onsuccess = () => {
          const tx = open.result.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').put(value, `draft:${value.user}`);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('The draft could not be seeded.'));
        };
      }),
    draft,
  );
  await page.goto('/post');
  await page
    .getByRole('dialog', { name: 'Continue your task?' })
    .getByRole('button', { name: 'Continue' })
    .click();
  return me.data.ulid;
}

export async function openReview(
  context: BrowserContext,
  page: Page,
  session: Session,
  patch: Record<string, unknown> = {},
) {
  const ulid = await openDraft(context, page, session, patch);
  await expect(page.getByRole('heading', { name: 'Check your task' })).toBeVisible();
  return ulid;
}
