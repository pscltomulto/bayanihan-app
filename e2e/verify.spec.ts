import { expect, test, type Page } from './support/test';
import { answer, axe, frames, noSideScroll, shot } from './support/screens';

async function toCheck(page: Page) {
  await page.goto('/verify');
  await page.getByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo/ }).check();
  await page.getByRole('button', { name: 'Take ID photo' }).click();
  const photo = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    canvas.getContext('2d')!.fillRect(0, 0, 400, 300);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b!), 'image/jpeg'),
    );
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  const buffer = Buffer.from(photo);
  await page
    .getByLabel('ID photo')
    .setInputFiles({ name: 'id.jpg', mimeType: 'image/jpeg', buffer });
  await page.getByLabel('Selfie').setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer });
}

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const tag = `${width}-${theme}`;

      test('Verify your ID: intro, upload path, check and send, refused and sent', async ({
        page,
      }) => {
        await page.goto('/verify');
        await expect(page.getByRole('button', { name: 'Take ID photo' })).toBeDisabled();
        await noSideScroll(page);
        await axe(page);
        await shot(page, `verify-intro-${tag}`);
        await toCheck(page);
        await axe(page);
        await shot(page, `verify-photos-${tag}`);
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect(page.getByRole('button', { name: 'Send for review' })).toBeEnabled();
        await axe(page);
        await shot(page, `verify-check-${tag}`);
        await answer(page, 'POST', '/me/verification', 422, {
          message: 'x',
          code: 'VALIDATION_FAILED',
          errors: { id_image: ['x'] },
        });
        await page.getByRole('button', { name: 'Send for review' }).click();
        await expect(page.getByRole('alert')).toContainText('The ID photo could not be used.');
        await axe(page);
        await shot(page, `verify-refused-${tag}`);
        await page.unroute('**/api/v1/me/verification');
        await answer(page, 'POST', '/me/verification', 201, {
          data: {
            status: 'pending',
            submitted_at: '2026-12-03T01:00:00Z',
            reject_reason: null,
            reviewed_at: null,
          },
        });
        await page.getByRole('button', { name: 'Send for review' }).click();
        await expect(
          page.getByRole('heading', { level: 1, name: 'Sent for review' }),
        ).toBeVisible();
        await axe(page);
        await shot(page, `verify-sent-${tag}`);
      });
    });
  }
}
