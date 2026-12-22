import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, CircleAlert, Image as ImageIcon, UserRound } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import type { Me } from '@/api/types';
import { upload } from '@/api/upload';
import { meQuery } from '@/auth/session';
import {
  deadlineIn,
  formatCountdown,
  useCountdown,
  type Deadline,
} from '@/components/forms/useCountdown';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { prepareImage } from '@/lib/image/compress';

function initials(name: string | null) {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return words.length === 0
    ? ''
    : `${words[0]![0]}${words.length > 1 ? words.at(-1)![0] : ''}`.toUpperCase();
}

const choice =
  'flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 text-left text-[0.9375rem] font-medium text-fg';

export function PhotoField({ me, disabled }: { me: Me; disabled: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState<'refused' | 'failed' | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);

  const send = useMutation({
    networkMode: 'always',
    mutationFn: async (file: File) => {
      const photo = await prepareImage(file, 'photo');
      const form = new FormData();
      form.append('photo', photo);
      return (await upload<{ data: Me }>('/me/photo', form, { onProgress: setProgress })).data;
    },
    onMutate: () => {
      setProblem(null);
      setProgress(0);
    },
    onSuccess: (user) => client.setQueryData(meQuery.queryKey, user),
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'ACCOUNT_SUSPENDED') {
        return void client.invalidateQueries({ queryKey: meQuery.queryKey });
      }
      if (error instanceof ApiError && error.status === 429) {
        return setRefusal(deadlineIn(error.retryAfter ?? 60));
      }
      setProblem(
        (error instanceof ApiError && error.status === 422) ||
          (error instanceof Error && error.name === 'ImageError')
          ? 'refused'
          : 'failed',
      );
    },
  });

  function picked(files: FileList | null) {
    const file = files?.[0];
    setOpen(false);
    if (file) send.mutate(file);
  }

  const percent = Math.round(progress * 100);
  return (
    <div className="mb-3 text-center">
      {/* The picture sits beside the button, not in it, so the button's name is only its label. */}
      <div className="relative mx-auto mb-2 grid size-22 place-items-center">
        {send.isPending ? (
          <span
            aria-hidden="true"
            className="grid size-22 place-items-center rounded-full bg-fg/70 text-[1rem] font-bold text-bg tabular-nums"
          >
            {percent}%
          </span>
        ) : me.photo_url && me.photo_url !== broken ? (
          <img
            src={me.photo_url}
            alt={t('profile.yourPhoto')}
            onError={() => setBroken(me.photo_url)}
            className="size-22 rounded-full object-cover"
          />
        ) : me.photo_url && !me.display_name ? (
          <span
            aria-hidden="true"
            className="grid size-22 place-items-center rounded-full bg-pri-soft text-pri-ink"
          >
            <UserRound size={32} />
          </span>
        ) : me.display_name ? (
          <span
            aria-hidden="true"
            className="grid size-22 place-items-center rounded-full bg-pri-soft text-[1.625rem] font-bold text-pri-ink"
          >
            {initials(me.display_name)}
          </span>
        ) : (
          <span
            aria-hidden="true"
            className="grid size-22 place-content-center justify-items-center gap-0.5 rounded-full border-2 border-dashed border-muted bg-card text-[0.75rem] font-semibold text-muted"
          >
            <Camera size={20} />
            {t('profile.addPhoto')}
          </span>
        )}
        <button
          ref={trigger}
          type="button"
          disabled={disabled || send.isPending || wait > 0}
          onClick={() => setOpen(true)}
          aria-label={me.photo_url ? t('profile.changePhoto') : t('profile.addPhoto')}
          aria-describedby={problem ? `${id}-problem` : undefined}
          className="absolute inset-0 rounded-full"
        >
          {!send.isPending && (me.photo_url || me.display_name) && (
            <span className="absolute right-0 bottom-0 grid size-8 place-items-center rounded-full border-2 border-bg bg-pri text-pri-fg">
              <Camera size={16} aria-hidden="true" />
            </span>
          )}
        </button>
      </div>
      {send.isPending && (
        <p className="m-0 text-[0.8125rem] text-muted" aria-live="polite">
          {t('profile.uploading')}
        </p>
      )}
      {wait > 0 && (
        <p role="alert" className="m-0 text-[0.875rem] font-medium text-warn-ink">
          <Trans
            i18nKey="profile.photoTooMany"
            components={{ time: <span className="tabular-nums">{formatCountdown(wait)}</span> }}
          />
        </p>
      )}
      {problem && (
        <p
          id={`${id}-problem`}
          role="alert"
          className="m-0 flex items-start justify-center gap-1.5 text-[0.875rem] font-medium text-bad-ink"
        >
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 flex-none" />
          {problem === 'refused' ? t('profile.photoRefused') : t('profile.photoFailed')}
        </p>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
          className="mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-left"
        >
          <SheetTitle className="m-0 text-section">{t('profile.photoSheet')}</SheetTitle>
          <SheetDescription className="mt-1 mb-3 text-[0.875rem]">
            {t('profile.photoSheetText')}
          </SheetDescription>
          <div className="overflow-hidden rounded-card border border-line">
            <label className={`${choice} border-b border-line`}>
              <Camera size={18} aria-hidden="true" className="text-muted" />
              {t('profile.takePhoto')}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="user"
                className="sr-only"
                onChange={(event) => picked(event.target.files)}
              />
            </label>
            <label className={choice}>
              <ImageIcon size={18} aria-hidden="true" className="text-muted" />
              {t('profile.choosePhoto')}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => picked(event.target.files)}
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-2 min-h-12 w-full text-[0.9375rem] font-bold text-fg"
          >
            {t('profile.cancel')}
          </button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
