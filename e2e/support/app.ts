import { expect, type Page } from './test';

export async function openApp(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.locator('main h1')).toBeVisible();
}
