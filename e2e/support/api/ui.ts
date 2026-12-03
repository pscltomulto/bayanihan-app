import { expect, type Page } from '@playwright/test';
import { codeSince, logMark } from './otp';

// Signs in through the screens, accepting the Terms and Privacy notice when asked.
export async function signInThroughUi(page: Page, number: string) {
  await page.goto('/sign-in');
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(number);
  const mark = logMark();
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  await page.getByRole('textbox', { name: 'Code' }).fill(codeSince(mark));
  await expect(page).not.toHaveURL(/\/sign-in/);
  if (page.url().endsWith('/start')) {
    await page.getByRole('button', { name: 'I agree and continue' }).click();
    await expect(page).not.toHaveURL(/\/start$/);
  }
}

export async function jpeg(page: Page, width = 1200, height = 900) {
  const bytes = await page.evaluate(
    async ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w!;
      canvas.height = h!;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#0F766E';
      context.fillRect(0, 0, w!, h!);
      context.fillStyle = '#FDE68A';
      context.fillRect(w! / 4, h! / 4, w! / 2, h! / 2);
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.9),
      );
      return [...new Uint8Array(await blob.arrayBuffer())];
    },
    [width, height],
  );
  return Buffer.from(bytes);
}
