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
  photoCount = 0,
) {
  const me = (await (await session.api.get('me')).json()) as { data: { ulid: string } };
  await context.addCookies((await session.api.storageState()).cookies);
  await seedDraft(page, me.data.ulid, patch, photoCount);
  await page.goto('/post');
  await page
    .getByRole('dialog', { name: 'Continue your task?' })
    .getByRole('button', { name: 'Continue' })
    .click();
  return me.data.ulid;
}

// The phone must already be on the app's origin as the signed-in user; nothing is navigated after.
export async function seedDraft(
  page: Page,
  user: string,
  patch: Record<string, unknown> = {},
  photoCount = 0,
) {
  await page.goto('/');
  const draft = {
    user,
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
    async ({ value, count }) => {
      // Real JPEGs made by the page, stored as the Blobs the form would have kept.
      const photos = [];
      for (let n = 0; n < count; n++) {
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 600;
        const context = canvas.getContext('2d')!;
        context.fillStyle = ['#2f6f4e', '#9a3412', '#1d4ed8', '#a16207'][n % 4]!;
        context.fillRect(0, 0, 800, 600);
        const blob = await new Promise<Blob>((done) =>
          canvas.toBlob((made) => done(made!), 'image/jpeg', 0.8),
        );
        photos.push({ id: `p${n}`, blob, name: `photo-${n + 1}.jpg` });
      }
      const draft = { ...value, photos: count > 0 ? photos : value.photos };
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('bayanihan', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('drafts');
        open.onsuccess = () => {
          const tx = open.result.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').put(draft, `draft:${draft.user}`);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('The draft could not be seeded.'));
        };
      });
    },
    { value: draft, count: photoCount },
  );
}

export async function openReview(
  context: BrowserContext,
  page: Page,
  session: Session,
  patch: Record<string, unknown> = {},
  photoCount = 0,
) {
  const ulid = await openDraft(context, page, session, patch, photoCount);
  await expect(page.getByRole('heading', { name: 'Check your task' })).toBeVisible();
  return ulid;
}
