import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { upload } from '@/api/upload';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FormAlert } from '@/components/forms/FormAlert';
import { PhotoPicker, type PickedPhoto } from '@/components/forms/PhotoPicker';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { useDecisionWait } from '@/screens/applicants/ApplicantsScreen';
import { refreshTaskViews } from '@/realtime/useTaskChannel';
import { locate } from '@/tasks/feed';
import type { TaskDetail } from '@/tasks/types';

export const maxWorkPhotos = 4;

// One location reading for the check-in; a refusal or no GPS still starts (the poster sees it flagged).
export async function checkIn(form: FormData) {
  try {
    const at = await locate();
    form.set('lat', at.lat.toFixed(6));
    form.set('lng', at.lng.toFixed(6));
    return true;
  } catch {
    return false;
  }
}

export function StartSheet({
  task,
  other,
  open,
  onOpenChange,
  onStarted,
}: {
  task: TaskDetail;
  other: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStarted: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const decisions = useDecisionWait('work.tooMany');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<'lost' | 'photo' | 'error' | null>(null);
  const [locationOff, setLocationOff] = useState(false);
  const [refused, setRefused] = useState<'cancelled' | 'changed' | null>(null);

  const start = async () => {
    if (progress !== null || !online || decisions.wait > 0) return;
    setProgress(0);
    setProblem(null);
    const form = new FormData();
    setLocationOff(!(await checkIn(form)));
    photos.forEach((photo, index) =>
      form.append('before_photos[]', photo.blob, `before-${index + 1}.jpg`),
    );
    try {
      await upload(`/tasks/${encodeURIComponent(task.ulid)}/start`, form, {
        onProgress: setProgress,
      });
      setProgress(null);
      setPhotos([]);
      refreshTaskViews(client, task.ulid);
      onStarted();
    } catch (error) {
      setProgress(null);
      if (!isApiError(error)) throw error;
      if (error.code === 'TOO_MANY_REQUESTS') return decisions.refuse(error);
      if (error.code === 'INVALID_TRANSITION') {
        onOpenChange(false);
        setRefused(
          (error.errors as { status?: string }).status === 'cancelled' ? 'cancelled' : 'changed',
        );
        refreshTaskViews(client, task.ulid);
        return;
      }
      setProblem(error.kind === 'network' ? 'lost' : error.status === 422 ? 'photo' : 'error');
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={(next) => progress === null && onOpenChange(next)}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="mx-auto max-h-[90dvh] max-w-[600px] gap-0 overflow-y-auto rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
          <SheetTitle className="m-0 text-[1.125rem] font-bold">{t('start.title')}</SheetTitle>
          <SheetDescription className="m-0 mt-1 text-[0.9375rem] text-fg">
            {t('start.body', { name: other })}
          </SheetDescription>
          <div className="mt-3">
            <PhotoPicker
              label={t('start.before')}
              photos={photos}
              max={maxWorkPhotos}
              disabled={progress !== null}
              onChange={setPhotos}
            />
          </div>
          <p className="m-0 mt-2 text-[0.8125rem] text-muted">
            {locationOff
              ? t('start.locationOff', { name: other })
              : t('start.location', { name: other })}
          </p>
          {problem && (
            <FormAlert className="mt-3">
              {problem === 'lost'
                ? t('start.lost')
                : problem === 'photo'
                  ? t('start.photo422')
                  : t('detail.error')}
            </FormAlert>
          )}
          {!online && <p className="m-0 mt-3 text-[0.875rem] text-muted">{t('start.offline')}</p>}
          {decisions.notice}
          <div className="mt-4 grid gap-2">
            <button
              type="button"
              className={primaryButton}
              aria-busy={progress !== null || undefined}
              disabled={!online || decisions.wait > 0 || progress !== null}
              onClick={() => void start()}
            >
              {progress !== null
                ? t('start.starting', { percent: Math.round(progress * 100) })
                : problem === 'lost'
                  ? t('common.tryAgain')
                  : t('start.confirm')}
            </button>
            <button
              type="button"
              disabled={progress !== null}
              onClick={() => onOpenChange(false)}
              className="min-h-12 rounded-control font-semibold text-fg disabled:opacity-50"
            >
              {t('start.notYet')}
            </button>
          </div>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={refused !== null}
        onOpenChange={(next) => !next && setRefused(null)}
        tone="pri"
        title={
          refused === 'cancelled'
            ? t('start.cancelledTitle', { name: other })
            : t('start.changedTitle')
        }
        confirm={t('common.ok')}
        onConfirm={() => setRefused(null)}
      >
        <p className="m-0">{refused === 'cancelled' ? t('start.cancelled') : t('start.changed')}</p>
      </ConfirmDialog>
    </>
  );
}
