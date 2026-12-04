import type { Page, Route } from '@playwright/test';
import { myTask } from './fixtures/tasks';
import { setGeolocation } from './support/geo';
import { expect, test } from './support/test';

const cors = (route: Route) => ({
  'Access-Control-Allow-Origin': route.request().headers()['origin'] ?? '*',
  'Access-Control-Allow-Credentials': 'true',
});

async function jpeg(page: Page, color: string) {
  const bytes = await page.evaluate(async (fill) => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    const context = canvas.getContext('2d')!;
    context.fillStyle = fill;
    context.fillRect(0, 0, 400, 300);
    const blob = await new Promise<Blob>((done) =>
      canvas.toBlob((made) => done(made!), 'image/jpeg'),
    );
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, color);
  return Buffer.from(bytes);
}

test('a photo whose answer was lost is checked against the task before it is sent again', async ({
  page,
  context,
}) => {
  await setGeolocation(context, { latitude: 9.3068, longitude: 123.3054, accuracy: 40 });
  let uploads = 0;
  await page.route(/\/api\/v1\/tasks\/\w+\/photos$/, async (route) => {
    uploads += 1;
    // The second upload reaches the API and is stored, but its answer never arrives.
    if (uploads === 2) return route.abort('connectionreset');
    return route.fulfill({
      status: 201,
      json: { data: { url: 'http://localhost:8000/storage/p.jpg', sort: uploads - 1 } },
      headers: cors(route),
    });
  });
  await page.route(new RegExp(`/api/v1/tasks/${myTask.ulid}$`), (route) =>
    route.fulfill({
      json: {
        data: {
          ...myTask,
          photos: [0, 1].map((sort) => ({ url: 'http://localhost:8000/storage/p.jpg', sort })),
        },
      },
      headers: cors(route),
    }),
  );

  await page.goto('/post');
  await page.getByRole('radio', { name: 'Repairs' }).click();
  await page.getByRole('textbox', { name: /Title/ }).fill('Clean the roof gutter');
  await page
    .getByRole('textbox', { name: /Description/ })
    .fill('One-storey house, about 12 m of gutter along the front.');
  for (const [n, color] of ['#2f6f4e', '#9a3412'].entries()) {
    await page.getByLabel('Add a photo').setInputFiles({
      name: `p${n}.jpg`,
      mimeType: 'image/jpeg',
      buffer: await jpeg(page, color),
    });
    await expect(page.getByRole('img', { name: `Photo ${n + 1}` })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Next: where' }).click();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await page.getByRole('button', { name: 'Next: when and points' }).click();
  await page
    .getByLabel('Date')
    .fill(new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10));
  await page.getByLabel('Time').fill('17:00');
  await page.getByRole('textbox', { name: 'Your offer' }).fill('400');
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Post task · hold 400 pts' }).click();

  await expect(page.getByText('Photo 2 didn’t upload')).toBeVisible();
  await page.getByRole('button', { name: 'Retry photo 2' }).click();
  await expect(page.getByRole('list', { name: 'Photos' }).getByRole('listitem')).toHaveText([
    'Photo 1Added',
    'Photo 2Added',
  ]);
  expect(uploads).toBe(2);
});
