import { useQuery } from '@tanstack/react-query';
import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Language } from '@/api/types';
import { checkType, ImageError } from '@/lib/image/checks';
import { prepareImage } from '@/lib/image/compress';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { categoriesQuery } from '@/screens/profile/lists';
import type { Draft } from '@/post/draft';
import { rules } from '@/post/rules';
import { points } from '@/tasks/format';

// From the posting answer: 'blocked' for CONTENT_BLOCKED (the word is never named), 'short' for a 422.
export type WhatErrors = Partial<Record<'category' | 'title' | 'description', 'blocked' | 'short'>>;

export const field =
  'mt-1 w-full rounded-control border border-line-strong bg-card px-3 py-2.5 text-base text-fg outline-none placeholder:text-muted focus:border-2 focus:border-pri focus:px-[11px] focus:py-[9px] aria-invalid:border-bad';

export const pill =
  "relative inline-flex min-h-10 max-w-full flex-none items-center rounded-full border border-line-strong bg-card px-4 text-left text-[0.875rem] font-semibold text-fg before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-[''] data-[state=on]:border-pri data-[state=on]:bg-pri-soft data-[state=on]:text-pri-ink";

export function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="m-0 mt-1 text-[0.8125rem] font-semibold text-bad-ink">
      {children}
    </p>
  );
}

function Thumb({ blob, n, onRemove }: { blob: Blob; n: number; onRemove: () => void }) {
  const { t } = useTranslation();
  const show = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img || typeof URL.createObjectURL !== 'function') return;
      const url = URL.createObjectURL(blob);
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
  return (
    <li className="relative size-20 flex-none overflow-hidden rounded-control bg-soft">
      <img ref={show} alt={t('post.what.photo', { n })} className="size-20 object-cover" />
      <button
        type="button"
        aria-label={t('post.what.remove', { n })}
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

export function StepWhat({
  draft,
  language,
  errors: server = {},
  onChange,
  onNext,
}: {
  draft: Draft;
  language: Language;
  errors?: WhatErrors;
  onChange: (patch: Partial<Draft>) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const categories = useQuery(categoriesQuery(language));
  const [local, setLocal] = useState<Partial<Record<keyof WhatErrors, string>>>({});
  const [photoError, setPhotoError] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const categoryRef = useRef<HTMLDivElement | null>(null);
  // Preparing a photo takes a while; a removal meanwhile must not come back with the new photo.
  const photos = useRef(draft.photos);
  useLayoutEffect(() => {
    photos.current = draft.photos;
  });

  const fromServer = (key: keyof WhatErrors, short: string) =>
    server[key] === 'blocked'
      ? t('post.what.blocked')
      : server[key] === 'short'
        ? short
        : undefined;
  const errors = {
    category: local.category ?? fromServer('category', t('post.what.needCategory')),
    title: local.title ?? fromServer('title', t('post.what.shortTitle')),
    description: local.description ?? fromServer('description', t('post.what.shortDescription')),
  };

  const check = () => {
    const title = draft.title.trim();
    const description = draft.description.trim();
    const found = {
      category: draft.category ? undefined : t('post.what.needCategory'),
      title: !title
        ? t('post.what.needTitle')
        : title.length < rules.titleMin
          ? t('post.what.shortTitle')
          : undefined,
      description: !description
        ? t('post.what.needDescription')
        : description.length < rules.descriptionMin
          ? t('post.what.shortDescription')
          : undefined,
    };
    setLocal(found);
    if (found.title) titleRef.current?.focus();
    else if (found.description) descriptionRef.current?.focus();
    else if (found.category) categoryRef.current?.querySelector('button')?.focus();
    return !found.category && !found.title && !found.description;
  };

  const addPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(false);
    try {
      checkType(file);
      setPreparing(true);
      const prepared = await prepareImage(file, 'task');
      onChange({
        photos: [
          ...photos.current,
          { id: crypto.randomUUID(), blob: prepared, name: prepared.name },
        ].slice(0, rules.photosMax),
      });
    } catch (error) {
      if (error instanceof ImageError) setPhotoError(true);
      else throw error;
    } finally {
      setPreparing(false);
    }
  };

  const full = draft.photos.length >= rules.photosMax;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (check()) onNext();
      }}
    >
      <h2 className="m-0 text-section">{t('post.what.heading')}</h2>

      <p id="post-category" className="mt-4 mb-1.5 text-[0.875rem] font-semibold">
        {t('post.what.category')}
      </p>
      <ToggleGroup.Root
        ref={categoryRef}
        type="single"
        value={draft.category ?? ''}
        onValueChange={(value) => {
          if (!value) return;
          onChange({ category: value });
          setLocal((current) => ({ ...current, category: undefined }));
        }}
        aria-labelledby="post-category"
        aria-describedby={errors.category ? 'post-category-error' : undefined}
        className="flex flex-wrap gap-2"
      >
        {categories.data?.map((category) => (
          <ToggleGroup.Item key={category.key} value={category.key} className={pill}>
            {category.label}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup.Root>
      <FieldError id="post-category-error">{errors.category}</FieldError>

      <label className="mt-4 block text-[0.875rem] font-semibold" htmlFor="post-title">
        {t('post.what.title')}
      </label>
      <input
        id="post-title"
        ref={titleRef}
        value={draft.title}
        maxLength={rules.titleMax}
        placeholder={t('post.what.titleHint')}
        aria-invalid={!!errors.title || undefined}
        aria-describedby={cn(errors.title && 'post-title-error', 'post-title-count')}
        onChange={(event) => {
          onChange({ title: event.target.value });
          setLocal((current) => ({ ...current, title: undefined }));
        }}
        className={field}
      />
      <div className="flex justify-between gap-2">
        <FieldError id="post-title-error">{errors.title}</FieldError>
        <p
          id="post-title-count"
          className="m-0 mt-1 ml-auto text-[0.75rem] text-muted tabular-nums"
        >
          {t('post.what.count', { n: points(draft.title.length), max: points(rules.titleMax) })}
        </p>
      </div>

      <label className="mt-3 block text-[0.875rem] font-semibold" htmlFor="post-description">
        {t('post.what.description')}
      </label>
      <textarea
        id="post-description"
        ref={descriptionRef}
        rows={4}
        value={draft.description}
        maxLength={rules.descriptionMax}
        placeholder={t('post.what.descriptionHint')}
        aria-invalid={!!errors.description || undefined}
        aria-describedby={cn(
          errors.description && 'post-description-error',
          'post-description-count',
        )}
        onChange={(event) => {
          onChange({ description: event.target.value });
          setLocal((current) => ({ ...current, description: undefined }));
        }}
        className={cn(field, 'resize-y')}
      />
      <div className="flex justify-between gap-2">
        <FieldError id="post-description-error">{errors.description}</FieldError>
        <p
          id="post-description-count"
          className="m-0 mt-1 ml-auto text-[0.75rem] text-muted tabular-nums"
        >
          {t('post.what.count', {
            n: points(draft.description.length),
            max: points(rules.descriptionMax),
          })}
        </p>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <p className="m-0 text-[0.875rem] font-semibold">{t('post.what.photos')}</p>
        {!full && (
          <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 px-1 text-[0.875rem] font-bold text-pri-ink focus-within:outline-3 focus-within:outline-focus">
            {preparing ? (
              <LoaderCircle size={18} aria-hidden="true" className="animate-spin" />
            ) : (
              <ImagePlus size={18} aria-hidden="true" />
            )}
            {t('post.what.add')}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label={t('post.what.addPhoto')}
              disabled={preparing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void addPhoto(file);
              }}
              className="sr-only"
            />
          </label>
        )}
      </div>
      {draft.photos.length > 0 && (
        <ul className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0">
          {draft.photos.map((photo, index) => (
            <Thumb
              key={photo.id}
              blob={photo.blob}
              n={index + 1}
              onRemove={() =>
                onChange({ photos: draft.photos.filter((item) => item.id !== photo.id) })
              }
            />
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {preparing ? t('post.what.preparing') : ''}
      </p>
      {photoError && (
        <p role="alert" className="m-0 mt-1 text-[0.8125rem] font-semibold text-bad-ink">
          {t('post.what.badPhoto')}
        </p>
      )}
      <p className="m-0 mt-1 text-[0.8125rem] text-muted">
        {full ? t('post.what.photosFull') : t('post.what.photosHint')}
      </p>

      <button type="submit" className={primaryButton}>
        {t('post.what.next')}
      </button>
    </form>
  );
}
