import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { RadioGroup } from 'radix-ui';
import { useMemo, useRef, useState, type RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError, type ApiError } from '@/api/errors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { refreshTaskViews } from '@/realtime/useTaskChannel';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { points } from '@/tasks/format';
import type { Rating, RatingBlock } from '@/trust/types';
import type { PartyTask } from './WorkView';

export type PaidState = {
  justPaid?: { auto: boolean; receives: number; fee: number; rating: RatingBlock | null };
};

const revealDays = 7;
const sheetClass =
  'mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]';

// Ratings show to the other side when both have rated, or 7 days after the task was completed (Q3).
function revealAt(task: PartyTask) {
  const done = task.completed_at ? Date.parse(task.completed_at) : Date.now();
  return new Date(done + revealDays * 86_400_000).toISOString();
}

export function StarRow({
  value,
  onChange,
  size = 36,
}: {
  value: number;
  onChange?: (stars: number) => void;
  size?: number;
}) {
  const { t } = useTranslation();
  const word = (n: number) => t(`rating.star.${n}`);
  if (!onChange) {
    return (
      <span
        role="img"
        aria-label={t('rating.starLabel', { n: value, word: word(value) })}
        className="inline-flex gap-0.5 text-warn"
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            size={size}
            aria-hidden="true"
            fill={n <= value ? 'currentColor' : 'none'}
          />
        ))}
      </span>
    );
  }
  return (
    <RadioGroup.Root
      value={String(value)}
      onValueChange={(next) => onChange(Number(next))}
      orientation="horizontal"
      aria-label={t('rating.stars')}
      className="flex gap-1"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <RadioGroup.Item
          key={n}
          value={String(n)}
          aria-label={t('rating.starLabel', { n, word: word(n) })}
          className={cn(
            'grid size-12 place-items-center rounded-full',
            n <= value ? 'text-warn' : 'text-line-strong',
          )}
        >
          <Star size={size} aria-hidden="true" fill={n <= value ? 'currentColor' : 'none'} />
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

export function RatingSheet({
  task,
  other,
  open,
  onOpenChange,
  initialStars = 0,
  returnTo,
}: {
  task: PartyTask;
  other: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialStars?: number;
  returnTo?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const [stars, setStars] = useState(initialStars);
  const [comment, setComment] = useState('');
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState(false);
  const throttled = isApiError(refusal, 'TOO_MANY_REQUESTS') ? refusal : null;
  const until = useMemo(
    () => (throttled ? deadlineIn(throttled.retryAfter ?? 60) : null),
    [throttled],
  );
  const wait = useCountdown(until);
  const role = task.my_role === 'poster' ? 'worker' : 'poster';

  const send = useMutation({
    mutationFn: () =>
      api<{ data: Rating }>(`/tasks/${encodeURIComponent(task.ulid)}/rating`, {
        method: 'POST',
        body: { stars, ...(comment.trim() ? { comment: comment.trim() } : {}) },
      }),
    onSuccess: () => {
      setSent(true);
      onOpenChange(false);
      refreshTaskViews(client, task.ulid);
    },
    onError: (error) => {
      if (isApiError(error) && error.kind === 'http') setRefusal(error);
      else setFailed(true);
      if (isApiError(error, 'RATING_CLOSED') || isApiError(error, 'ALREADY_RATED')) {
        refreshTaskViews(client, task.ulid);
      }
    },
  });

  const closed = isApiError(refusal, 'RATING_CLOSED');
  const already = isApiError(refusal, 'ALREADY_RATED');
  const blocked = isApiError(refusal, 'CONTENT_BLOCKED');
  const notNow = isApiError(refusal, 'INVALID_TRANSITION');
  const suspended = isApiError(refusal, 'ACCOUNT_SUSPENDED');
  const final = closed || already || notNow || suspended;
  const errors = (refusal?.errors ?? {}) as {
    rate_until?: string;
    rated_at?: string;
    stars?: string[];
  };
  const starsError = refusal?.status === 422 && !blocked ? errors.stars?.[0] : undefined;
  const unknown = !!refusal && !throttled && !final && !blocked && !starsError;

  return (
    <Sheet open={open} onOpenChange={(next) => !send.isPending && onOpenChange(next)}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className={sheetClass}
        onCloseAutoFocus={(event) => {
          // Sending, or a refusal that closed rating, removes the Rate button that opened the sheet.
          const justSent = sent;
          setSent(false);
          if ((task.rating?.can_rate && !justSent) || !returnTo?.current) return;
          event.preventDefault();
          returnTo.current.focus();
        }}
      >
        <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
        <SheetTitle className="m-0 text-[1.125rem] font-bold">
          {t('rating.sheetTitle', { name: other })}
        </SheetTitle>
        <SheetDescription className="m-0 mt-0.5 text-[0.875rem] text-muted wrap-anywhere">
          {t('rating.sheetFor', { title: task.title, role: t(`rating.role.${role}`) })}
        </SheetDescription>
        <div className="mt-3">
          <StarRow
            value={stars}
            onChange={final ? undefined : (n) => (setStars(n), setRefusal(null))}
          />
          <p className="m-0 mt-1 min-h-5 text-[0.9375rem] font-semibold" aria-live="polite">
            {stars ? t(`rating.star.${stars}`) : t('rating.tapStar')}
          </p>
        </div>
        {final ? (
          <>
            <p role="alert" className="m-0 mt-3 rounded-card bg-soft px-3 py-2.5 text-[0.9375rem]">
              {closed
                ? t('rating.closed', {
                    when: sentAt(errors.rate_until ?? task.rating?.rate_until ?? ''),
                  })
                : already
                  ? t('rating.already', {
                      when: sentAt(errors.rated_at ?? new Date().toISOString()),
                    })
                  : suspended
                    ? t('rating.suspended')
                    : t('rating.notNow')}
            </p>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="mt-3 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card font-bold text-fg"
            >
              {t('rating.close')}
            </button>
          </>
        ) : (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!stars || !online || send.isPending || wait > 0) return;
              setFailed(false);
              setRefusal(null);
              send.mutate();
            }}
          >
            <label htmlFor="rating-comment" className="mt-3 block text-[0.875rem] font-semibold">
              {t('rating.comment')}
            </label>
            <textarea
              id="rating-comment"
              rows={3}
              maxLength={300}
              value={comment}
              placeholder={t('rating.commentHint')}
              aria-invalid={blocked || undefined}
              aria-describedby="rating-comment-note"
              onChange={(event) => setComment(event.target.value)}
              className="mt-1 w-full rounded-control border border-line-strong bg-card px-3 py-2 text-[1rem] aria-invalid:border-bad"
            />
            <p
              id="rating-comment-note"
              className="m-0 flex justify-between gap-3 text-[0.8125rem] text-muted"
            >
              <span className="tabular-nums">{t('rating.counter', { n: comment.length })}</span>
              <span>{t('rating.masked')}</span>
            </p>
            {blocked && (
              <p role="alert" className="m-0 mt-2 text-[0.875rem] font-semibold text-bad-ink">
                {t('rating.blocked')}
              </p>
            )}
            {starsError && (
              <p role="alert" className="m-0 mt-2 text-[0.875rem] font-semibold text-bad-ink">
                {starsError}
              </p>
            )}
            {wait > 0 && (
              <p
                role="alert"
                className="m-0 mt-2 rounded-card bg-warn-soft px-3 py-2.5 text-[0.875rem] text-warn-ink"
              >
                <Trans
                  i18nKey="rating.tooMany"
                  components={{
                    time: (
                      <span className="font-semibold tabular-nums">{formatCountdown(wait)}</span>
                    ),
                  }}
                />
              </p>
            )}
            {failed && (
              <p role="alert" className="m-0 mt-2 text-[0.875rem] font-semibold text-bad-ink">
                {t('rating.failed')}
              </p>
            )}
            {unknown && (
              <p role="alert" className="m-0 mt-2 text-[0.875rem] font-semibold text-bad-ink">
                {t('rating.refused')}
              </p>
            )}
            {!online && (
              <p className="m-0 mt-2 text-[0.875rem] text-muted">{t('rating.offline')}</p>
            )}
            <button
              type="submit"
              aria-disabled={!stars || !online || wait > 0 || undefined}
              disabled={send.isPending}
              className={cn(primaryButton, 'aria-disabled:opacity-50')}
            >
              {send.isPending ? t('rating.sending') : t('rating.send')}
            </button>
            <p className="m-0 mt-1.5 text-center text-[0.8125rem] text-muted">
              {stars ? t('rating.final') : t('rating.chooseFirst')}
            </p>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Given({ title, rating, note }: { title: string; rating: Rating; note?: string }) {
  const { t } = useTranslation();
  return (
    <div className="py-2 first:pt-0 last:pb-0">
      <p className="m-0 flex items-center justify-between gap-2">
        <span className="font-bold">{title}</span>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-[0.75rem] font-bold',
            rating.visible ? 'bg-ok-soft text-ok-ink' : 'bg-soft text-muted',
          )}
        >
          {rating.visible ? t('rating.visible') : t('rating.hidden')}
        </span>
      </p>
      <StarRow value={rating.stars} size={18} />
      {rating.comment && (
        <p className="m-0 mt-1 text-[0.9375rem] wrap-anywhere">“{rating.comment}”</p>
      )}
      {note && <p className="m-0 mt-1 text-[0.8125rem] text-muted">{note}</p>}
    </div>
  );
}

export function RatingCard({ task, other }: { task: PartyTask; other: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [opens, setOpens] = useState(0);
  const section = useRef<HTMLElement | null>(null);
  const block = task.rating;
  if (task.status !== 'completed' || !block) return null;
  const until = sentAt(block.rate_until);
  const reveal = sentAt(revealAt(task));
  const card = 'mb-3 rounded-card border border-line bg-card px-3 py-3 text-[0.9375rem]';
  const rateButton = (
    <button
      type="button"
      onClick={() => {
        setOpens((n) => n + 1);
        setOpen(true);
      }}
      className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-pri px-4 font-bold text-pri-fg"
    >
      <Star size={18} aria-hidden="true" />
      {t('rating.rate', { name: other })}
    </button>
  );

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label={t('rating.ask', { name: other })}
      className={card}
    >
      {block.mine && (
        <Given
          title={
            block.theirs
              ? t('rating.youRated', { name: other })
              : t('rating.yours', { name: other })
          }
          rating={block.mine}
          note={
            block.mine.visible ? undefined : t('rating.hiddenNote', { name: other, when: reveal })
          }
        />
      )}
      {block.theirs && (
        <Given
          title={t('rating.theyRated', { name: other })}
          rating={block.theirs}
          note={
            block.can_rate ? t('rating.shownAfterWeek', { name: other, when: until }) : undefined
          }
        />
      )}
      {block.can_rate && !block.theirs && (
        <>
          <h3 className="m-0 text-[1rem] font-bold">{t('rating.ask', { name: other })}</h3>
          <p className="m-0 mt-1 text-[0.875rem] text-muted">
            {t('rating.cardNote', { until, name: other, reveal })}
          </p>
        </>
      )}
      {block.can_rate && rateButton}
      {!block.can_rate && !block.mine && (
        <>
          <h3 className="m-0 text-[1rem] font-bold">{t('rating.closedTitle')}</h3>
          <p className="m-0 mt-1 text-[0.875rem] text-muted">
            {t('rating.closedNote', { when: until })}
          </p>
        </>
      )}
      {(block.can_rate || open) && (
        <RatingSheet
          key={opens}
          task={task}
          other={other}
          open={open}
          onOpenChange={setOpen}
          returnTo={section}
        />
      )}
    </section>
  );
}

// The poster's success screen after Confirm, with the first tap on a star opening the rating sheet.
export function PaidSheet({ task, other }: { task: PartyTask; other: string }) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const paid = (location.state as PaidState | null)?.justPaid;
  const [rating, setRating] = useState(0);
  if (!paid) return null;
  const close = () => void navigate('.', { replace: true, state: null });
  const block = paid.rating;

  return (
    <>
      <Sheet open={!rating} onOpenChange={(open) => !open && close()}>
        <SheetContent side="bottom" showCloseButton={false} className={sheetClass}>
          <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
          <SheetTitle className="m-0 text-[1.25rem] font-bold">
            {paid.auto ? t('rating.alreadyTitle') : t('rating.paidTitle', { name: other })}
          </SheetTitle>
          <SheetDescription className="m-0 mt-1 text-[0.9375rem] text-fg">
            {t('rating.paidBody', {
              name: other,
              receives: points(paid.receives),
              fee: points(paid.fee),
            })}
          </SheetDescription>
          {block?.can_rate && (
            <div className="mt-4 rounded-card bg-soft px-3 py-3">
              <p className="m-0 font-bold">{t('rating.ask', { name: other })}</p>
              <div className="mt-1">
                <StarRow value={0} onChange={setRating} />
              </div>
              <p className="m-0 mt-1 text-[0.8125rem] text-muted">
                {t('rating.tapStarNote', { when: sentAt(block.rate_until) })}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={close}
            className="mt-3 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card font-bold text-fg"
          >
            {t('rating.backToTask')}
          </button>
        </SheetContent>
      </Sheet>
      {rating > 0 && (
        <RatingSheet
          task={task}
          other={other}
          open
          initialStars={rating}
          onOpenChange={(open) => {
            if (!open) close();
          }}
        />
      )}
    </>
  );
}
