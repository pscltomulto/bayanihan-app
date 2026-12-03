const MB = 1024 * 1024;

// The API's own limits (photo 5 MB; ID and selfie 8 MB; jpg, png, webp).
export const limits = {
  photo: { maxEdge: 1600, maxBytes: 5 * MB, targetBytes: 300 * 1024 },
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

export function checkType(file: Blob) {
  if (!(acceptedTypes as readonly string[]).includes(file.type)) throw new ImageError('type');
}
