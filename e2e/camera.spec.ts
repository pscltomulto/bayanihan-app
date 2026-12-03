import { expect, test, type Page } from './support/test';
import { axe, shot } from './support/screens';

test.use({
  viewport: { width: 360, height: 760 },
  hasTouch: true,
  isMobile: true,
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

async function openCamera(page: Page) {
  await page.goto('/verify');
  await page.getByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo/ }).check();
  await page.getByRole('button', { name: 'Take ID photo' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
}

test('the fake camera captures the ID and the selfie into Check and send', async ({ page }) => {
  await page.context().grantPermissions(['camera']);
  await openCamera(page);
  const view = page.getByLabel('Camera view for your ID photo');
  await expect(view).toBeVisible();
  await expect
    .poll(() => view.evaluate((video: HTMLVideoElement) => video.videoWidth))
    .toBeGreaterThan(0);
  await axe(page);
  await shot(page, 'camera-id-360-light');
  await page.getByRole('button', { name: 'Take photo' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your photo' })).toBeVisible();
  await shot(page, 'camera-check-360-light');
  await page.getByRole('button', { name: 'Use this photo' }).click();
  await expect(page.getByText('Put your face inside the oval')).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByLabel('Camera view for your selfie')
        .evaluate((video: HTMLVideoElement) => video.videoWidth),
    )
    .toBeGreaterThan(0);
  await shot(page, 'camera-selfie-360-light');
  await page.getByRole('button', { name: 'Take photo' }).click();
  await page.getByRole('button', { name: 'Use this photo' }).click();
  await expect(page).toHaveURL(/\/verify\/send$/);
  await expect(page.getByRole('button', { name: 'Send for review' })).toBeEnabled();
  const live = await page.evaluate(() => document.querySelectorAll('video').length);
  expect(live).toBe(0);
});

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme });

    test('a refused camera falls back to the upload path', async ({ page }) => {
      await page.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = () =>
          Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      });
      await openCamera(page);
      await expect(
        page.getByRole('heading', { level: 2, name: 'The camera is blocked' }),
      ).toBeVisible();
      await axe(page);
      await shot(page, `camera-blocked-360-${theme}`);
      await page.getByRole('link', { name: 'Upload a photo of my ID' }).click();
      await expect(page).toHaveURL(/\/verify\/photos$/);
      await expect(page.getByLabel('Selfie')).toHaveAttribute('capture', 'user');
    });
  });
}
