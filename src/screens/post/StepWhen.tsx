import { useQuery } from '@tanstack/react-query';
import { Switch } from 'radix-ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { checkDeadline, deadlineLabel, pickerBounds } from '@/post/deadline';
import type { Draft } from '@/post/draft';
import { rules } from '@/post/rules';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { points as format } from '@/tasks/format';
import type { Quote } from '@/tasks/types';
import { field, FieldError } from './StepWhat';

// From the posting answer: a 422 on points or deadline_at brings the poster back here.
export type WhenErrors = Partial<{ points: 'min' | 'over'; max: number; deadline: 'range' }>;

const hint = 'm-0 mt-1 text-[0.8125rem] text-muted';

function useSettled<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function StepWhen({
  draft,
  tier,
  errors: server = {},
  onChange,
  onNext,
}: {
  draft: Draft;
  tier: 0 | 1 | 2;
  errors?: WhenErrors;
  onChange: (patch: Partial<Draft>) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const [now] = useState(() => Date.now());
  const bounds = pickerBounds(now);
  const [date = '', time = ''] = draft.deadline.split('T');
  const [deadlineError, setDeadlineError] = useState<'missing' | 'soon' | 'late' | null>(null);
  const [pointsError, setPointsError] = useState(false);
  const dateRef = useRef<HTMLInputElement | null>(null);
  const timeRef = useRef<HTMLInputElement | null>(null);
  const offerRef = useRef<HTMLInputElement | null>(null);

  const offer = draft.points;
  const valid = offer !== null && offer >= rules.pointsMin;
  const asked = useSettled(offer, 400);
  const quote = useQuery({
    queryKey: ['quote', asked],
    queryFn: async ({ signal }) =>
      (await api<{ data: Quote }>(`/tasks/quote?points=${asked}`, { signal })).data,
    enabled: online && valid && asked === offer,
    staleTime: 30_000,
    retry: false,
  });
  const fresh = valid && quote.data?.points === offer ? quote.data : null;

  const tooMany = isApiError(quote.error, 'TOO_MANY_REQUESTS') ? quote.error : null;
  const refusal = useMemo(
    () => (tooMany ? deadlineIn(tooMany.retryAfter ?? 60, quote.errorUpdatedAt) : null),
    [tooMany, quote.errorUpdatedAt],
  );
  const wait = useCountdown(refusal);
  const { refetch } = quote;
  useEffect(() => {
    if (refusal && wait === 0) void refetch();
  }, [refusal, wait, refetch]);

  const over = fresh && offer! > fresh.max_points ? fresh.max_points : null;
  const serverOver = server.points === 'over' ? (server.max ?? fresh?.max_points ?? null) : null;
  const overMax = over ?? serverOver;
  const shortfall = fresh && !over && offer! > fresh.available ? offer! - fresh.available : 0;

  const setDeadline = (nextDate: string, nextTime: string) => {
    onChange({ deadline: `${nextDate}T${nextTime}` });
    setDeadlineError(null);
  };

  const review = () => {
    const found = checkDeadline(draft.deadline, Date.now()) ?? null;
    setDeadlineError(found);
    setPointsError(!valid);
    if (found) {
      (found === 'missing' && !date ? dateRef : timeRef).current?.focus();
      return;
    }
    if (!fresh || overMax || shortfall > 0) {
      offerRef.current?.focus();
      return;
    }
    onNext();
  };

  const deadlineMessage = deadlineError
    ? {
        missing: t('post.when.needDeadline'),
        soon: t('post.when.soon'),
        late: t('post.when.late'),
      }[deadlineError]
    : server.deadline === 'range'
      ? t('post.when.range')
      : undefined;
  const deadlineOk = !deadlineMessage && !checkDeadline(draft.deadline, now);

  const pointsMessage =
    offer !== null && offer < rules.pointsMin
      ? t('post.when.underMin', { min: rules.pointsMin })
      : server.points === 'min'
        ? t('post.when.underMin', { min: rules.pointsMin })
        : pointsError && offer === null
          ? t('post.when.needPoints')
          : overMax !== null
            ? t('post.when.overMax', { max: format(overMax) })
            : undefined;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        review();
      }}
    >
      <h2 className="m-0 text-section">{t('post.when.heading')}</h2>

      <fieldset className="m-0 mt-4 border-0 p-0">
        <legend className="mb-1.5 p-0 text-[0.875rem] font-semibold">
          {t('post.when.doneBy')}
        </legend>
        <div className="grid grid-cols-[1.4fr_1fr] gap-2">
          <input
            ref={dateRef}
            type="date"
            aria-label={t('post.when.date')}
            min={bounds.minDate}
            max={bounds.maxDate}
            value={date}
            required
            aria-invalid={(!!deadlineMessage && !date) || undefined}
            aria-describedby="post-deadline-hint"
            onChange={(event) => setDeadline(event.target.value, time)}
            className={cn(field, 'mt-0 min-h-12')}
          />
          <input
            ref={timeRef}
            type="time"
            aria-label={t('post.when.time')}
            step={300}
            value={time}
            required
            aria-invalid={!!deadlineMessage || undefined}
            aria-describedby="post-deadline-hint"
            onChange={(event) => setDeadline(date, event.target.value)}
            className={cn(field, 'mt-0 min-h-12')}
          />
        </div>
      </fieldset>
      <div id="post-deadline-hint">
        {deadlineMessage ? (
          <FieldError id="post-deadline-error">{deadlineMessage}</FieldError>
        ) : (
          <p className={hint}>{t('post.when.window', { latest: bounds.latest })}</p>
        )}
      </div>
      {deadlineOk && (
        <p className="m-0 mt-2 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
          <Trans
            i18nKey="post.when.summary"
            values={{ when: deadlineLabel(draft.deadline) }}
            components={{ b: <b /> }}
          />
        </p>
      )}

      <label className="mt-4 block text-[0.875rem] font-semibold" htmlFor="post-offer">
        {t('post.when.offer')}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id="post-offer"
          ref={offerRef}
          inputMode="numeric"
          autoComplete="off"
          value={offer === null ? '' : String(offer)}
          aria-invalid={!!pointsMessage || shortfall > 0 || undefined}
          aria-describedby="post-offer-hint"
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
            onChange({ points: digits ? Number(digits) : null });
            setPointsError(false);
          }}
          className={cn(field, 'mt-0 w-32 text-[1.375rem] font-bold tabular-nums')}
        />
        <span className="text-[0.9375rem] text-muted">
          {t('post.when.unit', { amount: format(offer ?? 0) })}
        </span>
      </div>
      <div id="post-offer-hint">
        {pointsMessage ? (
          <>
            <FieldError id="post-offer-error">{pointsMessage}</FieldError>
            {overMax !== null && tier === 1 && (
              <p className={hint}>
                <Trans
                  i18nKey="post.when.verify"
                  components={{ a: <Link to="/verify" className="font-bold text-pri-ink" /> }}
                />
              </p>
            )}
          </>
        ) : !online ? (
          <p className={hint}>{t('post.when.offline')}</p>
        ) : tooMany && wait > 0 ? (
          <p role="status" className="m-0 mt-1 text-[0.8125rem] font-semibold text-bad-ink">
            {t('post.when.tooMany', { wait: formatCountdown(wait) })}
          </p>
        ) : quote.isError && !tooMany ? (
          <p className="m-0 mt-1 text-[0.8125rem] font-semibold text-bad-ink">
            {t('post.when.quoteFailed')}{' '}
            <button
              type="button"
              onClick={() => void refetch()}
              className="font-bold text-pri-ink underline"
            >
              {t('common.tryAgain')}
            </button>
          </p>
        ) : fresh ? (
          <p className={hint}>
            <Trans
              i18nKey="post.when.limits"
              values={{
                min: rules.pointsMin,
                max: format(fresh.max_points),
                available: format(fresh.available),
              }}
              components={{ b: <b className="text-fg" /> }}
            />
          </p>
        ) : null}
      </div>

      {shortfall > 0 && fresh && (
        <div className="mt-3 rounded-card border border-bad/40 bg-bad-soft px-3 py-2.5 text-[0.875rem]">
          <p className="m-0">
            <b>{t('post.when.short', { n: format(shortfall) })}</b>{' '}
            {t('post.when.shortBody', { available: format(fresh.available) })}
          </p>
          <Link
            to={`/wallet?add=${shortfall}`}
            className="mt-2 inline-flex min-h-11 items-center rounded-control bg-card px-4 font-bold text-pri-ink"
          >
            {t('post.when.add', { n: format(shortfall) })}
          </Link>
        </div>
      )}

      {valid && !overMax && online && !(tooMany && wait > 0) && !quote.isError && (
        <dl
          role="list"
          aria-label={t('post.when.box')}
          aria-busy={!fresh || undefined}
          className="m-0 mt-3 grid gap-2 rounded-card border border-line bg-card px-3 py-3 text-[0.9375rem]"
        >
          {(
            [
              ['held', fresh && t('post.when.amount', { n: format(fresh.points) })],
              ['fee', fresh && t('post.when.feeAmount', { n: format(fresh.fee) })],
              ['receives', fresh && t('post.when.amount', { n: format(fresh.worker_receives) })],
            ] as const
          ).map(([key, value]) => (
            <div role="listitem" key={key} className="flex items-baseline justify-between gap-3">
              <dt className="text-muted">{t(`post.when.${key}`)}</dt>
              <dd className="m-0 font-bold tabular-nums">
                {value || (
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-20 animate-pulse rounded-full bg-soft align-middle"
                  />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="post-proof" className="block text-[0.9375rem] font-semibold">
            {t('post.when.proof')}
          </label>
          <p id="post-proof-hint" className={hint}>
            {t('post.when.proofHint')}
          </p>
        </div>
        <Switch.Root
          id="post-proof"
          checked={draft.proof}
          onCheckedChange={(checked) => onChange({ proof: checked })}
          aria-describedby="post-proof-hint"
          className="relative mt-0.5 h-8 w-13 flex-none rounded-full bg-line-strong transition-colors before:absolute before:-inset-1.5 before:content-[''] data-[state=checked]:bg-pri"
        >
          <Switch.Thumb className="block size-6 translate-x-1 rounded-full bg-card shadow transition-transform data-[state=checked]:translate-x-6" />
        </Switch.Root>
      </div>

      <button type="submit" className={primaryButton}>
        {t('post.when.next')}
      </button>
    </form>
  );
}
