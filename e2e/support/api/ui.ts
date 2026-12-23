import { expect, type Browser, type Page } from '@playwright/test';
import { codeSince, logMark } from './otp';
import { apiUrl, appUrl } from './env';
import { signInByRequest } from './sign-in';

// Signs in through the screens, accepting the Terms and Privacy notice when asked. Nothing is tapped on
// Welcome: a new account takes the English it shows (decision A2), an existing one keeps its own.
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

// A large camera-like JPEG (gradient with fine grain), made by the page, under the 5 MB pick limit.
export async function cameraJpeg(page: Page, seed: number) {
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

// A browser context signed in as this phone (cookies from a request sign-in), on the app.
export async function pageAs(browser: Browser, local: string) {
  const session = await signInByRequest(local);
  const context = await browser.newContext({ baseURL: appUrl });
  await context.addCookies((await session.api.storageState()).cookies);
  const page = await context.newPage();
  return { page, context, session };
}

// The local API has no public storage link, so its photo addresses are 404s and the app shows initials;
// this stands in for the static file server so a saved address is drawn as an image.
export async function serveStoredPhotos(page: Page, photo: Buffer) {
  await page.route(`${apiUrl}/storage/users/**`, (route) =>
    route.fulfill({ contentType: 'image/jpeg', body: photo }),
  );
}
