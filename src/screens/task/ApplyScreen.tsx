import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from 'radix-ui';
import { LoaderCircle, UserRound, WifiOff } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { isApiError, type ApiError } from '@/api/errors';
import { upload } from '@/api/upload';
import { useMe } from '@/auth/session';
import { FormAlert } from '@/components/forms/FormAlert';
import { PhotoPicker, type PickedPhoto } from '@/components/forms/PhotoPicker';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { cn } from '@/lib/utils';
import { manilaParts } from '@/post/deadline';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { field, FieldError } from '@/screens/post/StepWhat';
import { taskQuery } from '@/tasks/detail';
import { locate, usePosition } from '@/tasks/feed';
import { deadlineLong, points } from '@/tasks/format';
import type { MyApplication, TaskDetail } from '@/tasks/types';
import { Refused } from './TaskScreen';

const noteMax = 300;
const photosMax = 3;
const hour = 3_600_000;

// The API takes "Y-m-d\TH:i:sP"; Dumaguete has no daylight saving, so local time is always +08:00.
function startAt(date: string, time: string) {
  return `${date}T${time}:00+08:00`;
}

type Refusal =
  | { kind: 'blocked' }
  | { kind: 'start'; message: string }
  | { kind: 'final'; message: string; application?: string; tier?: boolean }
  | { kind: 'lost' }
  | { kind: 'error' };

function refusalOf(error: ApiError, t: TFunction): Refusal | null {
  switch (error.code) {
    case 'CONTENT_BLOCKED':
      return { kind: 'blocked' };
    case 'TIER_TOO_LOW':
      return { kind: 'final', message: t('apply.tier'), tier: true };
    case 'RELEASED_FROM_TASK':
      return { kind: 'final', message: t('apply.released') };
    case 'ALREADY_APPLIED': {
      const found = (error.errors as { application?: string | { ulid?: string } }).application;
      return {
        kind: 'final',
        message: t('apply.already'),
        application: typeof found === 'string' ? found : found?.ulid,
      };
    }
    case 'APPLICATIONS_CLOSED': {
      const reason = (error.errors as { reason?: string }).reason;
      const message =
        reason === 'full'
          ? t('apply.full')
          : reason === 'accepted'
            ? t('apply.accepted')
            : t('apply.closed');
      return { kind: 'final', message };
    }
    case 'DEADLINE_PASSED':
      return { kind: 'final', message: t('apply.deadline') };
    case 'TASK_UNDER_REVIEW':
      return { kind: 'final', message: t('apply.review') };
    default:
      return null;
  }
}

function Form({ task }: { task: TaskDetail }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const [opened] = useState(() => Date.now());
  const first = useMemo(() => manilaParts(Math.ceil(opened / hour) * hour), [opened]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(first.date);
  const [time, setTime] = useState(first.time);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [near, setNear] = useState(false);
  const [locationOff, setLocationOff] = useState(false);
  const [sending, setSending] = useState(false);
  const [checked, setChecked] = useState(false);
  // After a lost answer the next send may meet the application the first one created.
  const [sentOnce, setSentOnce] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [tooMany, setTooMany] = useState<ApiError | null>(null);
  const waitUntil = useMemo(
    () => (tooMany ? deadlineIn(tooMany.retryAfter ?? 60) : null),
    [tooMany],
  );
  const wait = useCountdown(waitUntil);

  const deadline = manilaParts(Date.parse(task.deadline_at));
  const now = manilaParts(opened);
  const today = now.date;
  const lastStart = manilaParts(Date.parse(task.deadline_at) - 5 * 60_000);
  const startError =
    !date || !time
      ? t('apply.startMissing')
      : Date.parse(startAt(date, time)) >= Date.parse(task.deadline_at)
        ? t('apply.startLate')
        : date < today
          ? t('apply.startPast')
          : null;
  const shownStartError = refusal?.kind === 'start' ? refusal.message : checked ? startError : null;

  const done = () => {
    void client.invalidateQueries({ queryKey: ['task', task.ulid] });
    void client.invalidateQueries({ queryKey: ['my-applications'] });
    const toast: ToastState = { toast: t('apply.sent') };
    void navigate(`/tasks/${task.ulid}`, { replace: true, state: toast });
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (startError || sending || !online || wait > 0) return;
    setSending(true);
    setRefusal(null);
    const form = new FormData();
    form.set('earliest_start_at', startAt(date, time));
    if (note.trim()) form.set('note', note.trim());
    if (near) {
      try {
        const at = await locate();
        form.set('lat', at.lat.toFixed(6));
        form.set('lng', at.lng.toFixed(6));
      } catch {
        setLocationOff(true);
      }
    }
    photos.forEach((photo, index) => form.append('photos[]', photo.blob, `photo-${index + 1}.jpg`));
    try {
      await upload<{ data: MyApplication }>(
        `/tasks/${encodeURIComponent(task.ulid)}/applications`,
        form,
      );
      done();
    } catch (error) {
      setSending(false);
      if (!isApiError(error)) throw error;
      if (error.code === 'TOO_MANY_REQUESTS') {
        setTooMany(error);
        return;
      }
      if (error.code === 'ALREADY_APPLIED' && sentOnce) {
        done();
        return;
      }
      const known = refusalOf(error, t);
      if (known) {
        setRefusal(known);
        return;
      }
      if (error.status === 422 && 'earliest_start_at' in error.errors) {
        const past = Date.parse(startAt(date, time)) < Date.now();
        setRefusal({ kind: 'start', message: past ? t('apply.startPast') : t('apply.startLate') });
        return;
      }
      setSentOnce(error.kind === 'network');
      setRefusal(error.kind === 'network' ? { kind: 'lost' } : { kind: 'error' });
    }
  };

  if (refusal?.kind === 'final') {
    return (
      <StateBlock
        tone={refusal.tier ? 'pri' : 'neutral'}
        icon={<UserRound size={28} aria-hidden="true" />}
        title={refusal.tier ? t('apply.tierTitle') : task.title}
      >
        <p className={stateText}>{refusal.message}</p>
        {refusal.tier ? (
          <Link
            to={`/profile?return=${encodeURIComponent(`/tasks/${task.ulid}`)}`}
            className={stateButton}
          >
            {t('apply.finish')}
          </Link>
        ) : refusal.application ? (
          <Link to={`/applications/${refusal.application}`} className={stateButton}>
            {t('apply.seeApplication')}
          </Link>
        ) : (
          <Link to="/" className={stateButton}>
            {t('apply.backToBrowse')}
          </Link>
        )}
      </StateBlock>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void send(event)}
      className="flex flex-1 flex-col px-4 lg:px-6"
    >
      <div className="mb-4 rounded-card bg-soft p-3">
        <h2 className="m-0 text-base leading-[1.3] font-semibold">{task.title}</h2>
        <p className="m-0 mt-1 text-[0.9375rem] font-semibold text-pri tabular-nums">
          <b className="font-extrabold">{points(task.worker_receives)}</b> pts{' '}
          <small className="text-[0.875rem] font-medium text-muted">
            · ₱{points(task.worker_receives)} {t('apply.receive')}
          </small>
        </p>
      </div>

      <label className="block text-[0.875rem] font-semibold" htmlFor="apply-note">
        {t('apply.note')}
      </label>
      <textarea
        id="apply-note"
        rows={3}
        value={note}
        maxLength={noteMax}
        placeholder={t('apply.noteHint')}
        aria-invalid={refusal?.kind === 'blocked' || undefined}
        aria-describedby={cn(refusal?.kind === 'blocked' && 'apply-note-error', 'apply-note-hint')}
        onChange={(event) => {
          setNote(event.target.value);
          if (refusal?.kind === 'blocked') setRefusal(null);
        }}
        className={cn(field, 'resize-y')}
      />
      {refusal?.kind === 'blocked' && (
        <FieldError id="apply-note-error">{t('apply.blocked')}</FieldError>
      )}
      <p
        id="apply-note-hint"
        className="m-0 mt-1 flex justify-between gap-2 text-[0.75rem] text-muted"
      >
        <span>{t('apply.hidden')}</span>
        <span className="tabular-nums">{t('apply.count', { n: note.length, max: noteMax })}</span>
      </p>

      <fieldset className="m-0 mt-4 border-0 p-0">
        <legend className="mb-1 p-0 text-[0.875rem] font-semibold">{t('apply.start')}</legend>
        <div className="flex flex-wrap gap-2">
          <input
            type="date"
            aria-label={t('apply.date')}
            min={today}
            max={deadline.date}
            value={date}
            required
            aria-invalid={!!shownStartError || undefined}
            aria-describedby="apply-start-hint"
            onChange={(event) => {
              setDate(event.target.value);
              if (refusal?.kind === 'start') setRefusal(null);
            }}
            className={cn(field, 'mt-0 min-h-12 min-w-0 flex-[1.2_1_9rem]')}
          />
          <input
            type="time"
            aria-label={t('apply.time')}
            step={300}
            min={date === today ? now.time : undefined}
            max={date === lastStart.date ? lastStart.time : undefined}
            value={time}
            required
            aria-invalid={!!shownStartError || undefined}
            aria-describedby="apply-start-hint"
            onChange={(event) => {
              setTime(event.target.value);
              if (refusal?.kind === 'start') setRefusal(null);
            }}
            className={cn(field, 'mt-0 min-h-12 min-w-0 flex-[1_1_8.5rem]')}
          />
        </div>
      </fieldset>
      <div id="apply-start-hint">
        {shownStartError ? (
          <FieldError id="apply-start-error">{shownStartError}</FieldError>
        ) : (
          <p className="m-0 mt-1 text-[0.8125rem] text-muted">
            {t('apply.startHint', { deadline: deadlineLong(task.deadline_at, opened) })}
          </p>
        )}
      </div>

      <PhotoPicker
        label={t('apply.photos')}
        photos={photos}
        max={photosMax}
        disabled={sending}
        onChange={setPhotos}
      />

      <div className="mt-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="apply-near" className="block text-[0.9375rem] font-semibold">
            {t('apply.distance')}
          </label>
          <p id="apply-near-hint" className="m-0 mt-0.5 text-[0.8125rem] text-muted">
            {t('apply.distanceHint')}
          </p>
          {locationOff && (
            <p role="status" className="m-0 mt-1 text-[0.8125rem] font-semibold text-warn-ink">
              {t('apply.locationOff')}
            </p>
          )}
        </div>
        <Switch.Root
          id="apply-near"
          checked={near}
          onCheckedChange={(on) => {
            setNear(on);
            setLocationOff(false);
          }}
          aria-describedby="apply-near-hint"
          className="relative mt-0.5 h-8 w-13 flex-none rounded-full bg-line-strong transition-colors before:absolute before:-inset-1.5 before:content-[''] data-[state=checked]:bg-pri"
        >
          <Switch.Thumb className="block size-6 translate-x-1 rounded-full bg-card shadow transition-transform data-[state=checked]:translate-x-6" />
        </Switch.Root>
      </div>

      <div className="sticky bottom-0 -mx-4 mt-auto border-t border-line bg-card px-4 pt-1 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:-mx-6 lg:px-6">
        {!online && <p className="m-0 mt-2 text-[0.875rem] text-fg">{t('apply.offline')}</p>}
        <RetryNotice seconds={wait} deadline={waitUntil} className="mt-2">
          {(left) => <Trans i18nKey="apply.tooMany" components={{ time: <>{left}</> }} />}
        </RetryNotice>
        {refusal?.kind === 'lost' && <FormAlert className="mt-2">{t('apply.lost')}</FormAlert>}
        {refusal?.kind === 'error' && <FormAlert className="mt-2">{t('apply.error')}</FormAlert>}
        <button
          type="submit"
          disabled={!online || wait > 0}
          aria-busy={sending || undefined}
          className={cn(primaryButton, 'lg:max-w-80')}
        >
          {sending && <LoaderCircle size={18} aria-hidden="true" className="animate-spin" />}
          {sending
            ? t('apply.sending')
            : refusal?.kind === 'lost'
              ? t('common.tryAgain')
              : t('apply.send')}
        </button>
        <p className="m-0 mt-2 text-center text-[0.8125rem] text-muted lg:max-w-80">
          {t('apply.noMoney')}
        </p>
      </div>
    </form>
  );
}

export default function ApplyScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const position = usePosition();
  const task = useQuery(taskQuery(ulid, position));
  const me = useMe();
  const online = useOnlineStatus();
  const data = task.data;

  // Someone who can't apply from here goes back to the task, whose bar says why.
  const closed =
    !!data &&
    (data.my_role !== null ||
      !!data.my_application ||
      !data.applications_open ||
      (!!me && me.status !== 'active'));

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('apply.title')} fallback={`/tasks/${ulid}`} />
      <OfflineBanner />
      {closed ? (
        <Navigate to={`/tasks/${ulid}`} replace />
      ) : data ? (
        <Form task={data} />
      ) : task.isError ? (
        <Refused error={task.error} onRetry={() => void task.refetch()} />
      ) : !online ? (
        <StateBlock
          tone="neutral"
          icon={<WifiOff size={28} aria-hidden="true" />}
          title={t('bar.offline')}
        />
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('apply.loading')}
        </p>
      )}
    </div>
  );
}
