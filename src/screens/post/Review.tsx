import { useQuery } from '@tanstack/react-query';
import { Clock, WifiOff } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { ApiError, isApiError } from '@/api/errors';
import type { Language } from '@/api/types';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { categoriesQuery } from '@/screens/profile/lists';
import { deadlineLabel } from '@/post/deadline';
import type { Draft } from '@/post/draft';
import { taskBody, timing } from '@/post/posting';
import { quoteQuery } from '@/post/quote';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { points as format } from '@/tasks/format';
import type { PosterTask } from '@/tasks/types';
import { FeeBox } from './FeeBox';

// Refusals the form shows here; the rest belong to a step or to the account and are handed back.
const shownHere = new Set([
  'INSUFFICIENT_POINTS',
  'LIMIT_REACHED',
  'IDEMPOTENCY_CONFLICT',
  'TOO_MANY_REQUESTS',
]);

function Notice({ tone, children }: { tone: 'bad' | 'warn' | 'neutral'; children: ReactNode }) {
  return (
    <div
      role="alert"
      className={cn(
        'mt-3 rounded-control px-3 py-2.5 text-[0.875rem] leading-[1.45]',
        tone === 'bad' && 'bg-bad-soft text-bad-ink',
        tone === 'warn' && 'bg-warn-soft text-warn-ink',
        tone === 'neutral' && 'bg-soft text-fg',
      )}
    >
      {children}
    </div>
  );
}

function Row({
  label,
  edit,
  locked,
  onEdit,
  children,
}: {
  label: string;
  edit: string;
  locked: boolean;
  onEdit: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <li className="flex items-start gap-3 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <h3 className="m-0 text-[0.8125rem] font-semibold text-muted">{label}</h3>
        <div className="mt-0.5 text-[0.9375rem] wrap-anywhere">{children}</div>
      </div>
      <button
        type="button"
        aria-label={edit}
        disabled={locked}
        aria-describedby={locked ? 'review-locked' : undefined}
        onClick={onEdit}
        className="min-h-11 flex-none rounded-control px-2 text-[0.875rem] font-bold text-pri-ink disabled:text-muted"
      >
        {t('post.review.edit')}
      </button>
    </li>
  );
}

export function Review({
  draft,
  language,
  update,
  flush,
  onEdit,
  onPosted,
  onRefused,
}: {
  draft: Draft;
  language: Language;
  update: (patch: Partial<Draft>) => void;
  flush: () => Promise<void>;
  onEdit: (step: 1 | 2 | 3) => void;
  onPosted: (task: PosterTask) => void;
  onRefused: (error: ApiError) => void;
}) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const categories = useQuery(categoriesQuery(language));
  const quote = useQuery({ ...quoteQuery(draft.points), enabled: online && draft.points !== null });
  const inFlight = useRef(false);
  const [phase, setPhase] = useState<'idle' | 'sending' | 'slow'>('idle');
  const [refusal, setRefusal] = useState<ApiError | null>(null);

  const tooMany = isApiError(refusal, 'TOO_MANY_REQUESTS') ? refusal : null;
  const [refusedAt, setRefusedAt] = useState(0);
  const deadline = useMemo(
    () => (tooMany ? deadlineIn(tooMany.retryAfter ?? 60, refusedAt) : null),
    [tooMany, refusedAt],
  );
  const wait = useCountdown(deadline);

  const sending = phase !== 'idle';
  // A request cut off by closing the app counts as unconfirmed when the draft is opened again.
  const unconfirmed = !sending && (draft.attempt === 'unconfirmed' || draft.attempt === 'sending');
  const locked = sending || unconfirmed;
  const points = draft.points ?? 0;
  const fresh = quote.data?.points === draft.points ? quote.data : null;

  const post = async () => {
    if (inFlight.current || !online || wait > 0) return;
    inFlight.current = true;
    const key = draft.key ?? crypto.randomUUID();
    // Sending starts before the save, or the draft's 'sending' would read as unconfirmed while it saves.
    setPhase('sending');
    setRefusal(null);
    update({ key, attempt: 'sending' });
    await flush();
    const controller = new AbortController();
    const slow = setTimeout(() => setPhase('slow'), timing.slow);
    const giveUp = setTimeout(() => controller.abort(), timing.giveUp);
    try {
      const task = await api<{ data: PosterTask }>('/tasks', {
        method: 'POST',
        body: taskBody(draft),
        idempotencyKey: key,
        signal: controller.signal,
      });
      // Flow discards the draft; nothing more is saved from here.
      onPosted(task.data);
      return;
    } catch (error) {
      if (error instanceof ApiError && error.kind !== 'network') {
        // A definite answer: nothing was posted under this key. Only a conflict needs a new one.
        update({ attempt: 'answered', key: error.code === 'IDEMPOTENCY_CONFLICT' ? null : key });
        setRefusal(error);
        setRefusedAt(Date.now());
        if (error.code === 'INSUFFICIENT_POINTS') void quote.refetch();
        if (!shownHere.has(error.code) && error.kind !== 'server') onRefused(error);
      } else {
        update({ attempt: 'unconfirmed' });
      }
      void flush();
    } finally {
      clearTimeout(slow);
      clearTimeout(giveUp);
      inFlight.current = false;
      setPhase('idle');
    }
  };

  const category =
    categories.data?.find((item) => item.key === draft.category)?.label ?? draft.category ?? '';
  const left = fresh ? fresh.available - points : null;
  const shortfall = fresh && fresh.available < points ? points - fresh.available : null;
  const b = { b: <b /> };

  return (
    <div>
      <h2 className="m-0 text-section">{t('post.review.check')}</h2>
      <ul className="m-0 mt-2 list-none p-0">
        <Row
          label={t('post.review.what')}
          edit={t('post.review.editWhat')}
          locked={locked}
          onEdit={() => onEdit(1)}
        >
          <p className="m-0 font-bold">{draft.title}</p>
          <p className="m-0 text-[0.875rem] text-muted">
            {t('post.review.photos', { category, count: draft.photos.length })}
          </p>
        </Row>
        <Row
          label={t('post.review.where')}
          edit={t('post.review.editWhere')}
          locked={locked}
          onEdit={() => onEdit(2)}
        >
          <p className="m-0">{t('post.review.spot', { m: draft.spot?.accuracy ?? 0 })}</p>
          <p className="m-0 text-[0.875rem] text-muted">
            {draft.landmark.trim()
              ? t('post.review.landmarkOnly', { landmark: draft.landmark.trim() })
              : t('post.review.onlyYou')}
          </p>
        </Row>
        <Row
          label={t('post.review.doneBy')}
          edit={t('post.review.editDoneBy')}
          locked={locked}
          onEdit={() => onEdit(3)}
        >
          <p className="m-0">{deadlineLabel(draft.deadline)}</p>
        </Row>
        <Row
          label={t('post.review.proof')}
          edit={t('post.review.editProof')}
          locked={locked}
          onEdit={() => onEdit(3)}
        >
          <p className="m-0">
            {draft.proof ? t('post.review.proofOn') : t('post.review.proofOff')}
          </p>
        </Row>
      </ul>
      {locked && (
        <p id="review-locked" className="m-0 text-[0.8125rem] text-muted">
          {t('post.review.editLocked')}
        </p>
      )}

      <FeeBox quote={fresh} />
      <p className="m-0 mt-2 text-[0.8125rem] text-muted">
        {t('post.review.refund', { n: format(points) })}
      </p>
      {left !== null && left >= 0 && (
        <p className="m-0 mt-1 text-[0.875rem]">
          <Trans
            i18nKey="post.review.leaves"
            values={{ left: format(left), available: format(fresh!.available) }}
            components={b}
          />
        </p>
      )}

      {phase === 'slow' && (
        <Notice tone="neutral">
          <Trans i18nKey="post.review.slow" components={b} />
        </Notice>
      )}
      {unconfirmed && (
        <Notice tone="warn">
          <Trans i18nKey="post.review.unconfirmed" components={b} />
        </Notice>
      )}
      {!sending && refusal && (
        <Notice tone={refusal.code === 'TOO_MANY_REQUESTS' ? 'neutral' : 'bad'}>
          {refusal.kind === 'server' ? (
            <Trans i18nKey="post.review.server" components={b} />
          ) : refusal.code === 'INSUFFICIENT_POINTS' ? (
            <>
              <p className="m-0">
                {shortfall && fresh ? (
                  <Trans
                    i18nKey="post.review.balance"
                    values={{ available: format(fresh.available), short: format(shortfall) }}
                    components={b}
                  />
                ) : (
                  <Trans i18nKey="post.review.balanceUnknown" components={b} />
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {shortfall && (
                  <Link
                    to={`/wallet?add=${shortfall}`}
                    className="inline-flex min-h-11 items-center rounded-control bg-card px-4 font-bold text-pri-ink"
                  >
                    {t('post.review.add', { n: format(shortfall) })}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => onEdit(3)}
                  className="inline-flex min-h-11 items-center rounded-control bg-card px-4 font-bold text-fg"
                >
                  {t('post.review.lower')}
                </button>
              </div>
            </>
          ) : refusal.code === 'LIMIT_REACHED' ? (
            <>
              <p className="m-0">
                <Trans
                  i18nKey="post.review.limit"
                  values={{ max: Number(refusal.errors.max) || 5 }}
                  components={b}
                />
              </p>
              <Link
                to="/my-tasks"
                className="mt-2 inline-flex min-h-11 items-center rounded-control bg-card px-4 font-bold text-pri-ink"
              >
                {t('post.review.myTasks')}
              </Link>
            </>
          ) : refusal.code === 'IDEMPOTENCY_CONFLICT' ? (
            <Trans i18nKey="post.review.conflict" components={b} />
          ) : tooMany ? (
            wait > 0 ? (
              <span className="flex gap-2">
                <Clock size={18} aria-hidden="true" className="mt-px flex-none" />
                <span>
                  <Trans
                    i18nKey="post.review.tooMany"
                    values={{ wait: formatCountdown(wait) }}
                    components={b}
                  />
                </span>
              </span>
            ) : null
          ) : (
            <Trans
              i18nKey="post.review.refused"
              values={{ message: refusal.message }}
              components={b}
            />
          )}
        </Notice>
      )}

      {!online && (
        <p className="m-0 mt-3 flex items-center gap-2 text-[0.875rem] font-semibold text-muted">
          <WifiOff size={16} aria-hidden="true" />
          {t('post.review.offline')}
        </p>
      )}

      <button
        type="button"
        onClick={() => void post()}
        disabled={wait > 0}
        aria-busy={sending || undefined}
        className={cn(primaryButton, 'gap-2')}
      >
        {sending
          ? t('post.review.posting')
          : unconfirmed || refusal?.kind === 'server'
            ? t('post.review.tryAgain')
            : wait > 0
              ? t('post.review.postIn', { wait: formatCountdown(wait) })
              : t('post.review.post', { n: format(points) })}
      </button>
    </div>
  );
}
