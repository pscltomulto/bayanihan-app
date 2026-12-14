import { expect, test, type Page, type Route } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { dayAfterTomorrow, openDraft, openReview } from '../support/api/draft';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, ledgerForTask, taskCountByKey } from '../support/api/tasks';

test.beforeAll(() => resetRateLimits());

type Session = Awaited<ReturnType<typeof signInByRequest>>;
type Wallet = { available: number; locked: number };

const wallet = async (session: Session) =>
  ((await (await session.api.get('wallet')).json()) as { data: Wallet }).data;

const isPost = (route: Route) =>
  route.request().method() === 'POST' && /\/api\/v1\/tasks$/.test(route.request().url());

// A large camera-like JPEG (gradient with fine grain), made by the page, under the 5 MB pick limit.
async function cameraJpeg(page: Page, seed: number) {
  const base64 = await page.evaluate(async (start) => {
    // A 4000×3000 gradient under a tiled grain: as heavy as a phone photo, fast to make.
    const tile = document.createElement('canvas');
    tile.width = 512;
    tile.height = 512;
    const tileContext = tile.getContext('2d')!;
    const grain = tileContext.createImageData(512, 512);
    let value = start;
    for (let i = 0; i < grain.data.length; i += 4) {
      value = (value * 1103515245 + 12345) & 0x7fffffff;
      grain.data.fill(value % 256, i, i + 3);
      grain.data[i + 3] = 255;
    }
    tileContext.putImageData(grain, 0, 0);
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext('2d')!;
    const gradient = context.createLinearGradient(0, 0, 4000, 3000);
    gradient.addColorStop(0, '#2f6f4e');
    gradient.addColorStop(1, '#d9b38c');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4000, 3000);
    context.globalAlpha = 0.18;
    context.fillStyle = context.createPattern(tile, 'repeat')!;
    context.fillRect(0, 0, 4000, 3000);
    const blob = await new Promise<Blob>((done) =>
      canvas.toBlob((made) => done(made!), 'image/jpeg', 0.85),
    );
    const url = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.readAsDataURL(blob);
    });
    return url.slice(url.indexOf(',') + 1);
  }, seed);
  return Buffer.from(base64, 'base64');
}

// The photos exactly as the form keeps them for upload; the multipart file part is these bytes unchanged.
function draftPhotoSizes(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const open = indexedDB.open('bayanihan', 1);
        open.onsuccess = () => {
          const all = open.result.transaction('drafts').objectStore('drafts').getAll();
          all.onsuccess = () => {
            open.result.close();
            // Kept as bytes since Safari's private sessions refuse a Blob (506fe8e); the upload sends these bytes.
            const drafts = all.result as { photos: { bytes: ArrayBuffer }[] }[];
            resolve(drafts.flatMap((draft) => draft.photos.map((photo) => photo.bytes.byteLength)));
          };
        };
      }),
  );
}

test('done when: each photo upload part is under 300 KB', async ({ context, page }) => {
  test.setTimeout(120_000);
  const local = phone(19, 1);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  // Records every file part exactly as the page hands it to the upload request.
  await page.addInitScript(() => {
    const parts: number[] = [];
    (window as unknown as { uploadParts: number[] }).uploadParts = parts;
    const original = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'send')!.value as (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) => void;
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData) {
        for (const value of body.values()) if (value instanceof Blob) parts.push(value.size);
      }
      original.call(this, body);
    };
  });
  await openDraft(context, page, session, { step: 1, title: '', description: '', category: null });
  await page.getByRole('radio', { name: 'Repairs' }).click();
  await page.getByRole('textbox', { name: /Title/ }).fill('Clean the roof gutter before the rains');
  await page
    .getByRole('textbox', { name: /Description/ })
    .fill('One-storey house, about 12 m of gutter along the front.');
  const picked: number[] = [];
  for (let n = 0; n < 4; n++) {
    const buffer = await cameraJpeg(page, n + 7);
    picked.push(buffer.length);
    await page
      .getByLabel('Add a photo')
      .setInputFiles({ name: `camera-${n + 1}.jpg`, mimeType: 'image/jpeg', buffer });
    await expect(page.getByRole('img', { name: `Photo ${n + 1}` })).toBeVisible();
  }
  expect(Math.min(...picked)).toBeGreaterThan(300 * 1024);

  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const kept = await draftPhotoSizes(page);
  expect(kept).toHaveLength(4);

  await page.getByRole('button', { name: 'Next: where' }).click();
  await page.getByRole('button', { name: 'Next: when and points' }).click();
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Post task · hold 400 pts' }).click();
  await expect(page.getByRole('list', { name: 'Photos' }).getByRole('listitem')).toHaveText(
    ['Photo 1Added', 'Photo 2Added', 'Photo 3Added', 'Photo 4Added'],
    { timeout: 30_000 },
  );
  const sent = await page.evaluate(
    () => (window as unknown as { uploadParts: number[] }).uploadParts,
  );
  console.log(
    `picked ${picked.join(', ')} bytes; kept for upload ${kept.join(', ')}; file parts sent ${sent.join(', ')}`,
  );
  expect(sent).toHaveLength(4);
  for (const size of sent) expect(size).toBeLessThan(300 * 1024);
  expect([...sent].sort()).toEqual([...kept].sort());
  await session.api.dispose();
});

for (const lost of ['the request never reached the API', 'the answer was lost'] as const) {
  test(`done when: Try again posts once when ${lost}`, async ({ context, page }) => {
    const local = phone(19, lost === 'the answer was lost' ? 3 : 2);
    createCompleteUser(local);
    fundWallet(local, 1000);
    const session = await signInByRequest(local);
    const before = await wallet(session);
    const keys: string[] = [];
    const statuses: number[] = [];
    await page.route(/\/api\/v1\/tasks$/, async (route) => {
      if (!isPost(route)) return route.fallback();
      keys.push(route.request().headers()['idempotency-key']!);
      if (keys.length === 1) {
        if (lost === 'the request never reached the API')
          return route.abort('internetdisconnected');
        const reached = await route.fetch();
        statuses.push(reached.status());
        return route.abort('connectionreset');
      }
      const answer = await route.fetch();
      statuses.push(answer.status());
      return route.fulfill({ response: answer });
    });
    await openReview(context, page, session, { deadline: `${dayAfterTomorrow()}T17:00` });
    await page.getByRole('button', { name: 'Post task · hold 400 pts' }).click();
    await expect(page.getByText(/We couldn’t confirm your post\./)).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Your task is live' })).toBeVisible();

    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    expect(statuses).toEqual(lost === 'the answer was lost' ? [201, 200] : [201]);
    expect(taskCountByKey(keys[0]!)).toBe(1);

    const after = await wallet(session);
    console.log(
      `${lost}: available ${before.available} → ${after.available}, locked ${before.locked} → ${after.locked}`,
    );
    expect(before.available - after.available).toBe(400);
    expect(after.locked - before.locked).toBe(400);

    const href = await page.getByRole('link', { name: 'See my task' }).getAttribute('href');
    const ulid = href!.split('/').pop()!;
    const groups = ledgerForTask(ulid);
    console.log(
      `${lost}: ledger ${JSON.stringify(groups.map(({ types, sum, rows }) => ({ types, sum, rows })))}`,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]!.sum).toBe(0);
    await session.api.dispose();
  });
}
