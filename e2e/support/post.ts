import { expect, type Page } from './test';

export async function toStep2(page: Page) {
  await page.goto('/post');
  await page.getByRole('radio', { name: 'Repairs' }).click();
  await page.getByRole('textbox', { name: /Title/ }).fill('Clean the roof gutter');
  await page
    .getByRole('textbox', { name: /Description/ })
    .fill('One-storey house, about 12 m of gutter along the front.');
  await page.getByRole('button', { name: 'Next: where' }).click();
  await expect(page.getByRole('heading', { name: 'Step 2 of 3 · Where' })).toBeVisible();
}
