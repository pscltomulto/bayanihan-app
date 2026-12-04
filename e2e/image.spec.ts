import { build } from 'vite';
import { expect, test } from './support/test';

let bundle = '';

test.beforeAll(async () => {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: 'src/lib/image/compress.ts', formats: ['iife'], name: 'imageLib' },
    },
  });
  const [result] = Array.isArray(output) ? output : [output];
  bundle = (result as { output: { code?: string }[] }).output[0]!.code!;
});

type Result = { width: number; height: number; bytes: number; type: string; top: number[] };

test.beforeEach(async ({ page }) => {
  await page.goto('/welcome');
  await page.addScriptTag({ content: bundle });
});

test('a 4000 × 3000 phone photo comes out at most 1600 px and 300 KB', async ({ page }) => {
  const result = await page.evaluate(async (): Promise<Result> => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext('2d')!;
    const noise = context.createImageData(4000, 3000);
    for (let i = 0; i < noise.data.length; i++) noise.data[i] = (i * 7919) % 251;
    context.putImageData(noise, 0, 0);
    const source = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.95),
    );
    const lib = (
      window as unknown as { imageLib: { prepareImage: (f: File, k: string) => Promise<File> } }
    ).imageLib;
    const out = await lib.prepareImage(
      new File([source], 'big.jpg', { type: 'image/jpeg' }),
      'photo',
    );
    const bitmap = await createImageBitmap(out);
    return { width: bitmap.width, height: bitmap.height, bytes: out.size, type: out.type, top: [] };
  });
  expect(result.type).toBe('image/jpeg');
  expect(Math.max(result.width, result.height)).toBe(1600);
  expect(result.width / result.height).toBeCloseTo(4 / 3, 2);
  expect(result.bytes).toBeLessThanOrEqual(300 * 1024);
});

for (const kind of ['photo', 'task'] as const) {
  test(`a ${kind} the camera stored sideways (EXIF orientation 6) comes out upright`, async ({
    page,
  }) => {
    const result = await page.evaluate(async (kind): Promise<Result> => {
      const canvas = document.createElement('canvas');
      canvas.width = 200;
      canvas.height = 100;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#FF0000';
      context.fillRect(0, 0, 100, 100);
      context.fillStyle = '#0000FF';
      context.fillRect(100, 0, 100, 100);
      const plain = new Uint8Array(
        await (
          await new Promise<Blob>((resolve) =>
            canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.95),
          )
        ).arrayBuffer(),
      );
      // APP1 "Exif" with one IFD entry: Orientation (0x0112) = 6, rotate 90° clockwise to display.
      const tiff = [
        0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0,
        0,
      ];
      const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
      const length = payload.length + 2;
      const app1 = [0xff, 0xe1, length >> 8, length & 0xff, ...payload];
      const rotated = new Uint8Array([...plain.slice(0, 2), ...app1, ...plain.slice(2)]);
      const lib = (
        window as unknown as { imageLib: { prepareImage: (f: File, k: string) => Promise<File> } }
      ).imageLib;
      const out = await lib.prepareImage(
        new File([rotated], 'side.jpg', { type: 'image/jpeg' }),
        kind,
      );
      const bitmap = await createImageBitmap(out, { imageOrientation: 'none' });
      const check = document.createElement('canvas');
      check.width = bitmap.width;
      check.height = bitmap.height;
      const checkContext = check.getContext('2d')!;
      checkContext.drawImage(bitmap, 0, 0);
      const top = [...checkContext.getImageData(bitmap.width / 2, 10, 1, 1).data];
      return { width: bitmap.width, height: bitmap.height, bytes: out.size, type: out.type, top };
    }, kind);
    expect({ width: result.width, height: result.height }).toEqual({ width: 100, height: 200 });
    expect(result.top[0]).toBeGreaterThan(200);
    expect(result.top[2]).toBeLessThan(60);
  });
}

test('a task photo of pure noise still comes out at most 300 KB', async ({ page }) => {
  const result = await page.evaluate(async (): Promise<Result> => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext('2d')!;
    const noise = context.createImageData(4000, 3000);
    // Xorshift noise is the worst case for JPEG; the cap must still hold.
    let seed = 2463534242;
    for (let i = 0; i < noise.data.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      noise.data[i] = (i & 3) === 3 ? 255 : seed & 255;
    }
    context.putImageData(noise, 0, 0);
    const source = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.95),
    );
    const lib = (
      window as unknown as { imageLib: { prepareImage: (f: File, k: string) => Promise<File> } }
    ).imageLib;
    const out = await lib.prepareImage(
      new File([source], 'noise.jpg', { type: 'image/jpeg' }),
      'task',
    );
    const bitmap = await createImageBitmap(out);
    return { width: bitmap.width, height: bitmap.height, bytes: out.size, type: out.type, top: [] };
  });
  expect(result.bytes).toBeLessThanOrEqual(300 * 1024);
  expect(Math.max(result.width, result.height)).toBeLessThanOrEqual(1600);
  expect(result.width / result.height).toBeCloseTo(4 / 3, 2);
});
