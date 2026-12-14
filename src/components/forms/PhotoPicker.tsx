import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { checkType, ImageError } from '@/lib/image/checks';
import { prepareImage } from '@/lib/image/compress';

export type PickedPhoto = { id: string; blob: Blob };

function Thumb({ photo, n, onRemove }: { photo: PickedPhoto; n: number; onRemove: () => void }) {
  const { t } = useTranslation();
  const show = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img || typeof URL.createObjectURL !== 'function') return;
      const url = URL.createObjectURL(photo.blob);
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [photo.blob],
  );
  return (
    <li className="relative size-20 flex-none overflow-hidden rounded-control bg-soft">
      <img ref={show} alt={t('photos.photo', { n })} className="size-20 object-cover" />
      <button
        type="button"
        aria-label={t('photos.remove', { n })}
        onClick={onRemove}
        className="absolute top-0 right-0 grid size-11 place-items-start justify-items-end p-1"
      >
        <span className="grid size-6 place-items-center rounded-full bg-fg text-bg">
          <X size={14} aria-hidden="true" />
        </span>
      </button>
    </li>
  );
}

// Every photo is shrunk to the 300 KB task size on the phone before it is kept, so a send on a
// weak signal carries the smallest file the API will take.
export function PhotoPicker({
  label,
  hint,
  photos,
  max,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  photos: PickedPhoto[];
  max: number;
  disabled?: boolean;
  onChange: (next: PickedPhoto[]) => void;
}) {
  const { t } = useTranslation();
  const [preparing, setPreparing] = useState(false);
  const [refused, setRefused] = useState(false);
  // A removal while a photo is being prepared must not come back with the new photo.
  const current = useRef(photos);
  useEffect(() => {
    current.current = photos;
  }, [photos]);
  const full = photos.length >= max;

  const add = async (file: File | undefined) => {
    if (!file) return;
    setRefused(false);
    setPreparing(true);
    try {
      checkType(file);
      const blob = await prepareImage(file, 'task');
      onChange([...current.current, { id: crypto.randomUUID(), blob }].slice(0, max));
    } catch (error) {
      if (error instanceof ImageError) setRefused(true);
      else throw error;
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 text-[0.875rem] font-semibold">{label}</p>
        {!full && (
          <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 px-1 text-[0.875rem] font-bold text-pri-ink focus-within:outline-3 focus-within:outline-focus has-disabled:cursor-default has-disabled:opacity-60">
            {preparing ? (
              <LoaderCircle size={18} aria-hidden="true" className="animate-spin" />
            ) : (
              <ImagePlus size={18} aria-hidden="true" />
            )}
            {t('photos.add')}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label={t('photos.addLabel', { label })}
              disabled={preparing || disabled}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void add(file);
              }}
              className="sr-only"
            />
          </label>
        )}
      </div>
      {photos.length > 0 && (
        <ul aria-label={label} className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0">
          {photos.map((photo, index) => (
            <Thumb
              key={photo.id}
              photo={photo}
              n={index + 1}
              onRemove={() => onChange(photos.filter((item) => item.id !== photo.id))}
            />
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {preparing ? t('photos.preparing') : ''}
      </p>
      {refused && (
        <p role="alert" className="m-0 mt-1 text-[0.8125rem] font-semibold text-bad-ink">
          {t('photos.refused')}
        </p>
      )}
      {(hint || full) && (
        <p className="m-0 mt-1 text-[0.8125rem] text-muted">
          {full ? t('photos.full', { n: max }) : hint}
        </p>
      )}
    </div>
  );
}
