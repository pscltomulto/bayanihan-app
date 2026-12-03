import { describe, expect, test, vi } from 'vitest';
import { ImageError, checkType, limits } from './checks';
import { pickQuality, prepareImage, scaledSize } from './compress';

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

  test.each(['image/gif', 'image/heic', 'application/pdf', ''])('%s is refused', (type) => {
    expect(() => checkType(new File(['x'], 'a', { type }))).toThrow(ImageError);
  });

  test('prepareImage refuses a GIF before reading it', async () => {
    await expect(
      prepareImage(new File(['GIF89a'], 'a.gif', { type: 'image/gif' }), 'photo'),
    ).rejects.toMatchObject({ reason: 'type' });
  });
});
