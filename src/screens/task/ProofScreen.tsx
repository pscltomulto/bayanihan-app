import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { upload } from '@/api/upload';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { dockClass } from '@/components/dock';
import { FormAlert } from '@/components/forms/FormAlert';
import { PhotoPicker, type PickedPhoto } from '@/components/forms/PhotoPicker';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton } from '@/components/StateBlock';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { refreshTaskViews } from '@/realtime/useTaskChannel';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { useDecisionWait } from '@/components/forms/useDecisionWait';
import { field, FieldError } from '@/screens/post/StepWhat';
import { taskQuery } from '@/tasks/detail';
import { firstName } from '@/tasks/format';
import type { TaskDetail } from '@/tasks/types';
import { checkIn, maxWorkPhotos } from './StartSheet';
import { Refused } from './TaskScreen';

const noteMax = 300;

type Problem = 'lost' | 'required' | 'photo' | 'blocked' | 'error';

function Form({ task }: { task: TaskDetail }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const decisions = useDecisionWait('work.tooMany');
  const other = firstName(task.poster?.display_name);
  const required = task.proof_photos_required;
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [changed, setChanged] = useState(false);
  const missing = required && photos.length === 0;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (missing || progress !== null || !online || decisions.wait > 0) return;
    setProgress(0);
    setProblem(null);
    const form = new FormData();
    if (note.trim()) form.set('note', note.trim());
    await checkIn(form);
    photos.forEach((photo, index) => form.append('photos[]', photo.blob, `after-${index + 1}.jpg`));
    try {
      await upload(`/tasks/${encodeURIComponent(task.ulid)}/proof`, form, {
        onProgress: setProgress,
      });
      refreshTaskViews(client, task.ulid);
      const toast: ToastState = { toast: t('proof.sent', { name: other }) };
      void navigate(`/tasks/${task.ulid}`, { replace: true, state: toast });
    } catch (error) {
      setProgress(null);
      if (!isApiError(error)) throw error;
      if (error.code === 'TOO_MANY_REQUESTS') return decisions.refuse(error);
      if (error.code === 'INVALID_TRANSITION') {
        refreshTaskViews(client, task.ulid);
        setChanged(true);
        return;
      }
      if (error.code === 'CONTENT_BLOCKED') return setProblem('blocked');
      if (error.status === 422) {
        return setProblem(Object.keys(error.errors).includes('photos') ? 'required' : 'photo');
      }
      setProblem(error.kind === 'network' ? 'lost' : 'error');
    }
  };

  return (
    <form
      onSubmit={(event) => void send(event)}
      className="flex flex-1 flex-col px-4 lg:px-6"
      noValidate
    >
      <OfflineBanner lead={t('offline.lead')} className="mx-0" message={t('proof.offline')} />
      <PhotoPicker
        label={required ? t('proof.photosRequired', { name: other }) : t('proof.photosOptional')}
        photos={photos}
        max={maxWorkPhotos}
        disabled={progress !== null}
        onChange={setPhotos}
      />
      {problem === 'required' && (
        <FieldError id="proof-photos-error">{t('proof.required', { name: other })}</FieldError>
      )}
      {problem === 'photo' && (
        <FieldError id="proof-photos-error">{t('proof.photo422')}</FieldError>
      )}

      <label htmlFor="proof-note" className="mt-4 block text-[0.9375rem] font-semibold">
        {t('proof.note', { name: other })}
      </label>
      <textarea
        id="proof-note"
        value={note}
        maxLength={noteMax}
        rows={4}
        disabled={progress !== null}
        aria-invalid={problem === 'blocked' || undefined}
        aria-describedby={
          problem === 'blocked' ? 'proof-note-help proof-note-error' : 'proof-note-help'
        }
        placeholder={t('proof.placeholder', { name: other })}
        onChange={(event) => {
          setNote(event.target.value);
          if (problem === 'blocked') setProblem(null);
        }}
        className={cn(field, 'mt-1 h-auto py-2.5')}
      />
      <p
        id="proof-note-help"
        className="m-0 mt-1 flex justify-between gap-3 text-[0.8125rem] text-muted"
      >
        <span>{t('proof.masked')}</span>
        <span className="tabular-nums">
          {note.length} / {noteMax}
        </span>
      </p>
      {problem === 'blocked' && <FieldError id="proof-note-error">{t('proof.blocked')}</FieldError>}
      <p className="m-0 mt-3 text-[0.8125rem] text-muted">{t('proof.location')}</p>

      <div className={dockClass}>
        {(problem === 'lost' || problem === 'error') && (
          <FormAlert className="mb-3">
            {problem === 'lost' ? t('proof.lost') : t('detail.error')}
          </FormAlert>
        )}
        {decisions.notice}
        {progress !== null && (
          <div className="mb-3">
            <div
              role="progressbar"
              aria-label={t('proof.sending', { percent: Math.round(progress * 100) })}
              aria-valuenow={Math.round(progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 overflow-hidden rounded-full bg-soft"
            >
              <span
                className="block h-full bg-pri transition-[width]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <p className="m-0 mt-1 text-[0.8125rem] text-muted">{t('proof.keepOpen')}</p>
          </div>
        )}
        <button
          type="submit"
          className={primaryButton}
          aria-busy={progress !== null || undefined}
          disabled={missing || !online || decisions.wait > 0 || progress !== null}
        >
          {progress !== null
            ? t('proof.sending', { percent: Math.round(progress * 100) })
            : missing
              ? t('proof.needPhoto')
              : problem === 'lost'
                ? t('common.tryAgain')
                : t('proof.send')}
        </button>
      </div>
      <ConfirmDialog
        open={changed}
        onOpenChange={setChanged}
        tone="pri"
        title={t('proof.changedTitle')}
        confirm={t('proof.backToTask')}
        onConfirm={() => void navigate(`/tasks/${task.ulid}`, { replace: true })}
      >
        <p className="m-0">{t('proof.changed')}</p>
      </ConfirmDialog>
    </form>
  );
}

export default function ProofScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const task = useQuery(taskQuery(ulid, null));
  const data = task.data;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('proof.title')} fallback={`/tasks/${ulid}`} />
      {data && data.my_role === 'worker' && data.status === 'in_progress' ? (
        <Form task={data} />
      ) : data ? (
        <StateBlock
          tone="neutral"
          icon={<SearchX size={28} aria-hidden="true" />}
          title={t('proof.notNow')}
        >
          <Link to={`/tasks/${ulid}`} className={stateButton}>
            {t('proof.backToTask')}
          </Link>
        </StateBlock>
      ) : task.isError ? (
        <Refused error={task.error} onRetry={() => void task.refetch()} />
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('application.loading')}
        </p>
      )}
    </div>
  );
}
