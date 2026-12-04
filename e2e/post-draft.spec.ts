import { expect, test } from './support/test';

test('a reload keeps the draft, its photo included, on this phone', async ({ page }) => {
  await page.goto('/post');
  await page.getByRole('textbox', { name: /Title/ }).fill('Water the plants twice');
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
  await page
    .getByLabel('Add a photo')
    .setInputFiles({ name: 'plants.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo) });
  await expect(page.getByRole('img', { name: 'Photo 1' })).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await page.reload();
  const sheet = page.getByRole('dialog', { name: 'Continue your task?' });
  await expect(sheet.getByText('Water the plants twice')).toBeVisible();
  await sheet.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('textbox', { name: /Title/ })).toHaveValue('Water the plants twice');
  const thumb = page.getByRole('img', { name: 'Photo 1' });
  await expect(thumb).toBeVisible();
  await expect
    .poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(400);
});
