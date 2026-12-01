import { expect, test, type Page } from '@playwright/test';
import { splashScreens } from './fixtures/splash';

const teal = [15, 118, 110] as const;

type Scan = {
  width: number;
  height: number;
  corners: number[][];
  topCentre: number[];
  translucent: number;
  white: number;
  whiteOutsideCircle: number;
  whiteOutsideBand: number;
};

function scan(page: Page, url: string, circle: number, band: number) {
  return page.evaluate(
    async ({ url, circle, band }): Promise<Scan> => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const { naturalWidth: w, naturalHeight: h } = image;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d', { colorSpace: 'srgb' })!;
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, w, h, { colorSpace: 'srgb' }).data;
      const at = (x: number, y: number) => [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
      let translucent = 0;
      let white = 0;
      let whiteOutsideCircle = 0;
      let whiteOutsideBand = 0;
      const radius = circle * w;
      const half = band * w;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (data[i + 3]! < 255) translucent++;
          if (data[i]! > 128 && data[i + 3]! > 0) {
            white++;
            if (Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) > radius) whiteOutsideCircle++;
            if (Math.abs(x + 0.5 - w / 2) > half || Math.abs(y + 0.5 - h / 2) > half) {
              whiteOutsideBand++;
            }
          }
        }
      }
      return {
        width: w,
        height: h,
        corners: [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)],
        topCentre: at(Math.floor(w / 2), 1),
        translucent,
        white,
        whiteOutsideCircle,
        whiteOutsideBand,
      };
    },
    { url, circle, band },
  );
}

function expectTeal(pixel: number[] | undefined) {
  expect(pixel?.slice(0, 3)).toEqual([...teal]);
  expect(pixel?.[3]).toBe(255);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

for (const size of [192, 512]) {
  test(`icon-${size}.png is a rounded teal tile with the white mark`, async ({ page }) => {
    const result = await scan(page, `/icons/icon-${size}.png`, 0.5, 0.5);
    expect([result.width, result.height]).toEqual([size, size]);
    for (const corner of result.corners) expect(corner[3]).toBe(0);
    expectTeal(result.topCentre);
    expect(result.white).toBeGreaterThan(size * size * 0.05);
  });
}

test('icon-maskable-512.png is full-bleed teal with the mark inside the safe zone', async ({
  page,
}) => {
  const result = await scan(page, '/icons/icon-maskable-512.png', 0.4, 0.5);
  expect([result.width, result.height]).toEqual([512, 512]);
  for (const corner of result.corners) expectTeal(corner);
  expect(result.translucent).toBe(0);
  expect(result.white).toBeGreaterThan(512 * 512 * 0.05);
  expect(result.whiteOutsideCircle).toBe(0);
});

test('apple-touch-icon-180.png is full-bleed opaque teal with the mark', async ({ page }) => {
  const result = await scan(page, '/icons/apple-touch-icon-180.png', 0.5, 0.5);
  expect([result.width, result.height]).toEqual([180, 180]);
  for (const corner of result.corners) expectTeal(corner);
  expect(result.translucent).toBe(0);
  expect(result.white).toBeGreaterThan(180 * 180 * 0.05);
});

for (const { width, height } of splashScreens) {
  test(`splash/iphone-${width}x${height}.png is opaque teal with the mark in the middle`, async ({
    page,
  }) => {
    const result = await scan(page, `/icons/splash/iphone-${width}x${height}.png`, 1, 0.15);
    expect([result.width, result.height]).toEqual([width, height]);
    for (const corner of result.corners) expectTeal(corner);
    expect(result.translucent).toBe(0);
    expect(result.white).toBeGreaterThan(width * width * 0.01);
    expect(result.whiteOutsideBand).toBe(0);
  });
}
