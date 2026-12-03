import { checkType, ImageError, limits, type ImageKind } from './checks';

export const qualities = [0.82, 0.74, 0.66, 0.58, 0.5];

export function scaledSize(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export async function pickQuality(
  encode: (quality: number) => Promise<Blob>,
  targetBytes: number,
  maxBytes: number,
) {
  let blob: Blob | null = null;
  for (const quality of qualities) {
    blob = await encode(quality);
    if (blob.size <= targetBytes) return blob;
  }
  if (!blob || blob.size > maxBytes) throw new ImageError('size');
  return blob;
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

function decodeWithElement(file: File) {
  return new Promise<Decoded>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () =>
      resolve({
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageError('unreadable'));
    };
    image.src = url;
  });
}

// Older iOS has no createImageBitmap options; an image element there still follows the EXIF orientation.
async function decode(file: File): Promise<Decoded> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  } catch {
    return decodeWithElement(file);
  }
}

// Phones send 4000 px photos of several MB; ours go out at most 1600 px (2000 for IDs, so text stays legible).
export async function prepareImage(file: File, kind: ImageKind): Promise<File> {
  checkType(file);
  const { maxEdge, maxBytes, targetBytes } = limits[kind];

  const image = await decode(file);
  const { width, height } = scaledSize(image.width, image.height, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    image.release();
    throw new ImageError('unreadable');
  }
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, width, height);
  context.drawImage(image.source, 0, 0, width, height);
  image.release();

  const encode = (quality: number) =>
    new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new ImageError('unreadable'))),
        'image/jpeg',
        quality,
      ),
    );
  const blob = await pickQuality(encode, targetBytes ?? maxBytes, maxBytes);
  const name = file.name.replace(/\.[^.]*$/, '') || 'photo';
  return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
}
