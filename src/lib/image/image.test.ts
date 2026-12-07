import { afterEach, describe, expect, test, vi } from 'vitest';
import { ImageError, checkType, limits } from './checks';
import { pickQuality, pickSized, prepareImage, scaledSize } from './compress';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function blobOf(size: number) {
  return new Blob([new Uint8Array(size)], { type: 'image/jpeg' });
}

describe('scaledSize', () => {
  test.each([
    [4000, 3000, 1600, { width: 1600, height: 1200 }],
    [3000, 4000, 1600, { width: 1200, height: 1600 }],
    [4032, 3024, 2000, { width: 2000, height: 1500 }],
    [800, 600, 1600, { width: 800, height: 600 }],
  ])('%i × %i within %i px is %o', (width, height, edge, expected) => {
    expect(scaledSize(width, height, edge)).toEqual(expected);
  });
});

describe('pickQuality', () => {
  test('keeps the first quality under the target', async () => {
    const encode = vi.fn((quality: number) =>
      Promise.resolve(blobOf(quality > 0.8 ? 500_000 : 250_000)),
    );
    const blob = await pickQuality(encode, 300_000, 5_000_000);
    expect(blob.size).toBe(250_000);
    expect(encode.mock.calls.map(([quality]) => quality)).toEqual([0.82, 0.74]);
  });

  test('steps down to the lowest quality and accepts it when it is under the limit', async () => {
    const encode = vi.fn<(quality: number) => Promise<Blob>>(() =>
      Promise.resolve(blobOf(400_000)),
    );
    const blob = await pickQuality(encode, 300_000, 5_000_000);
    expect(blob.size).toBe(400_000);
    expect(encode.mock.calls.map(([quality]) => quality)).toEqual([0.82, 0.74, 0.66, 0.58, 0.5]);
  });

  test('refuses when even the lowest quality is over the API limit', async () => {
    const encode = vi.fn<(quality: number) => Promise<Blob>>(() =>
      Promise.resolve(blobOf(6_000_000)),
    );
    await expect(pickQuality(encode, 300_000, 5_000_000)).rejects.toMatchObject({ reason: 'size' });
  });
});

describe('checks', () => {
  test('the limits match the API: 5 MB photos, 8 MB ID photos', () => {
    expect(limits.photo.maxBytes).toBe(5 * 1024 * 1024);
    expect(limits.id.maxBytes).toBe(8 * 1024 * 1024);
    expect(limits.photo.maxEdge).toBe(1600);
    expect(limits.id.maxEdge).toBe(2000);
  });

  test.each(['image/jpeg', 'image/png', 'image/webp'])('%s is accepted', (type) => {
    expect(() => checkType(new File(['x'], 'a', { type }))).not.toThrow();
  });

  // The browser decides: an iPhone may hand over HEIC or no type at all, and the upload is always JPEG.
  test.each(['image/heic', 'image/heif', ''])('%s is left to decoding', (type) => {
    expect(() => checkType(new File(['x'], 'a', { type }))).not.toThrow();
  });

  test.each(['image/gif', 'application/pdf', 'video/mp4'])('%s is refused', (type) => {
    expect(() => checkType(new File(['x'], 'a', { type }))).toThrow(ImageError);
  });

  test('a file with no type that will not decode is refused as unreadable', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.reject(new DOMException('bad', 'InvalidStateError'))),
    );
    stubImage(null);
    await expect(prepareImage(new File(['x'], 'a', { type: '' }), 'photo')).rejects.toMatchObject({
      reason: 'unreadable',
    });
    expect(vi.mocked(URL).revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  test('prepareImage refuses a GIF before reading it', async () => {
    await expect(
      prepareImage(new File(['GIF89a'], 'a.gif', { type: 'image/gif' }), 'photo'),
    ).rejects.toMatchObject({ reason: 'type' });
  });
});

function stubImage(size: { width: number; height: number } | null) {
  class FakeImage {
    naturalWidth = size?.width ?? 0;
    naturalHeight = size?.height ?? 0;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      setTimeout(() => (size ? this.onload?.() : this.onerror?.()), 0);
    }
  }
  vi.stubGlobal('Image', FakeImage);
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
}

describe('prepareImage on a browser without createImageBitmap options', () => {
  test('falls back to an image element and still scales to the limit', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.reject(new TypeError('options not supported'))),
    );
    stubImage({ width: 4000, height: 3000 });
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
      callback(new Blob([new Uint8Array(1000)], { type: 'image/jpeg' }));
    });
    const file = await prepareImage(new File(['x'], 'IMG_1.HEIC', { type: 'image/heic' }), 'photo');
    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('IMG_1.jpg');
    expect(drawImage.mock.calls[0]!.slice(1)).toEqual([0, 0, 1600, 1200]);
    expect(vi.mocked(URL).revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});

describe('task photos: a hard 300 KB cap', () => {
  const KB = 1024;
  test('the task kind matches the API rule for task photos', () => {
    expect(limits.task).toEqual({ maxEdge: 1600, maxBytes: 300 * KB, targetBytes: 300 * KB });
  });

  test('steps quality down first, then the longest edge, until the photo fits', async () => {
    const tried: string[] = [];
    // Size falls with quality and with the square of the edge; only 1024 px at 0.66 fits.
    const encode = (edge: number, quality: number) => {
      tried.push(`${edge}@${quality}`);
      return Promise.resolve(
        new Blob([new Uint8Array(Math.round((edge / 1024) ** 2 * quality * 450 * KB))]),
      );
    };
    const blob = await pickSized(encode, [1600, 1280, 1024, 800], 300 * KB);
    expect(blob.size).toBeLessThanOrEqual(300 * KB);
    expect(tried.at(-1)).toBe('1024@0.66');
    expect(tried).toContain('1600@0.5');
    expect(tried).toContain('1280@0.5');
  });

  test('never returns a photo over the cap', async () => {
    const encode = () => Promise.resolve(new Blob([new Uint8Array(400 * KB)]));
    await expect(pickSized(encode, [1600, 800], 300 * KB)).rejects.toMatchObject({
      reason: 'size',
    });
  });
});

describe('prepareImage draws what it encodes', () => {
  function fakeCanvas(bytes: number) {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.reject(new TypeError('options not supported'))),
    );
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
    } as never);
    const canvases = new Set<HTMLCanvasElement>();
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      callback,
    ) {
      canvases.add(this);
      callback(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
    });
    return { drawImage, toBlob, canvases };
  }

  test('a 300 × 150 photo, the size of a new canvas, is still drawn', async () => {
    stubImage({ width: 300, height: 150 });
    const { drawImage } = fakeCanvas(1000);
    await prepareImage(new File(['x'], 'small.jpg', { type: 'image/jpeg' }), 'task');
    expect(drawImage).toHaveBeenCalledOnce();
    expect(drawImage.mock.calls[0]!.slice(1)).toEqual([0, 0, 300, 150]);
  });

  test('edges at or above the photo’s own size are tried once, as the photo itself', async () => {
    stubImage({ width: 1000, height: 750 });
    const { toBlob, drawImage } = fakeCanvas(400 * 1024);
    await expect(
      prepareImage(new File(['x'], 'mid.jpg', { type: 'image/jpeg' }), 'task'),
    ).rejects.toMatchObject({ reason: 'size' });
    expect(drawImage.mock.calls.map((call): unknown[] => (call as unknown[]).slice(3))).toEqual([
      [1000, 750],
      [800, 600],
    ]);
    expect(toBlob).toHaveBeenCalledTimes(2 * 5);
  });

  test('the canvas is emptied afterwards, even when the photo cannot fit', async () => {
    stubImage({ width: 4000, height: 3000 });
    const { canvases } = fakeCanvas(400 * 1024);
    await expect(
      prepareImage(new File(['x'], 'big.jpg', { type: 'image/jpeg' }), 'task'),
    ).rejects.toMatchObject({ reason: 'size' });
    expect([...canvases].map((canvas) => [canvas.width, canvas.height])).toEqual([[0, 0]]);
  });
});
