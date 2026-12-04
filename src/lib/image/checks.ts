const MB = 1024 * 1024;

// The API's own limits (photo 5 MB; ID and selfie 8 MB; jpg, png, webp). Task photos are held
// to 300 KB here, so a post's photos stay light on a weak signal.
export const limits = {
  photo: { maxEdge: 1600, maxBytes: 5 * MB, targetBytes: 300 * 1024 },
  task: { maxEdge: 1600, maxBytes: 300 * 1024, targetBytes: 300 * 1024 },
  id: { maxEdge: 2000, maxBytes: 8 * MB, targetBytes: null },
} as const;

export type ImageKind = keyof typeof limits;

export const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export class ImageError extends Error {
  readonly reason: 'type' | 'size' | 'unreadable';

  constructor(reason: ImageError['reason']) {
    super(`The image was refused: ${reason}.`);
    this.name = 'ImageError';
    this.reason = reason;
  }
}

// iPhones may hand over HEIC or a file with no type; decoding decides, and the upload is always JPEG.
const leftToDecoding = ['', 'image/heic', 'image/heif'];

export function checkType(file: Blob) {
  if (![...acceptedTypes, ...leftToDecoding].includes(file.type)) throw new ImageError('type');
}
