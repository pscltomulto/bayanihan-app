import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { refreshTaskViews } from '@/realtime/useTaskChannel';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { useDecisionWait } from '@/components/forms/useDecisionWait';
import { points } from '@/tasks/format';
import { useNowUntil } from '@/lib/useNowUntil';
import { problemUntil } from '@/screens/trust/problemWindow';
import type { PaidState } from './Rating';
import type { PartyTask } from './WorkView';

const lastHoursMs = 2 * 3_600_000;

function hoursMinutes(ms: number) {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} m` : `${minutes} m`;
}

export function AutoRelease({ task, other }: { task: PartyTask; other: string }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  if (task.status !== 'proof_submitted' || !task.auto_release_at) return null;
  const at = Date.parse(task.auto_release_at);
  const left = at - now;
  const late = left <= lastHoursMs;
  const span = task.proof_submitted_at ? at - Date.parse(task.proof_submitted_at) : 0;
  const done = span > 0 ? Math.min(1, Math.max(0, 1 - left / span)) : 0;
  return (
    <section
      aria-labelledby="auto-release"
      className={cn(
        'mb-3 rounded-card border px-3 py-2.5',
        late ? 'border-warn bg-warn-soft text-warn-ink' : 'border-line bg-card',
      )}
    >
      <h3 id="auto-release" className="m-0 text-[0.875rem] font-bold">
        {task.my_role === 'worker' ? t('countdown.worker') : t('countdown.poster', { name: other })}
      </h3>
      <p className="m-0 mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <time dateTime={task.auto_release_at} className="text-[1rem] font-semibold">
          {sentAt(task.auto_release_at)}
        </time>
        <span data-left className="text-[0.875rem] font-semibold tabular-nums">
          {t('countdown.left', { time: hoursMinutes(left) })}
        </span>
      </p>
      <div
        role="progressbar"
        aria-label={t('countdown.label')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(done * 100)}
        aria-valuetext={t('countdown.left', { time: hoursMinutes(left) })}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft"
      >
        <span
          className={cn('block h-full', late ? 'bg-warn' : 'bg-pri')}
          style={{ width: `${Math.round(done * 100)}%` }}
        />
      </div>
    </section>
  );
}

export function ConfirmDock({ task, other }: { task: PartyTask; other: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const decisions = useDecisionWait('work.tooMany');
  const [open, setOpen] = useState(false);
  const [notQuite, setNotQuite] = useState(false);
  const [hold, setHold] = useState(false);
  const [lost, setLost] = useState(false);
  const now = useNowUntil(task.auto_release_at ? Date.parse(task.auto_release_at) : null);
  const until = problemUntil(task, now);

  const confirm = useMutation({
    mutationFn: () =>
      api<{ data: PartyTask }>(`/tasks/${encodeURIComponent(task.ulid)}/confirm`, {
        method: 'POST',
      }),
    onSuccess: ({ data }) => {
      setOpen(false);
      refreshTaskViews(client, task.ulid);
      void client.invalidateQueries({ queryKey: ['wallet'] });
      // The success sheet on the task page replaces the I6 toast (U6 decision 1).
      const state: PaidState = {
        justPaid: {
          auto: data.completed_by === 'system',
          receives: data.worker_receives,
          fee: data.fee,
          rating: data.rating ?? null,
        },
      };
      void navigate('.', { replace: true, state });
    },
    onError: (error) => {
      if (isApiError(error, 'TOO_MANY_REQUESTS')) return decisions.refuse(error);
      // The API pays once however often it is asked, so a lost answer is simply tried again.
      if (isApiError(error) && error.kind === 'network') return setLost(true);
      setOpen(false);
      if (isApiError(error, 'INVALID_TRANSITION')) setHold(true);
      refreshTaskViews(client, task.ulid);
    },
  });

  const row = 'flex justify-between gap-3 py-1.5';
  return (
    <>
      <button
        type="button"
        className={primaryButton}
        disabled={!online || decisions.wait > 0}
        onClick={() => setOpen(true)}
      >
        {t('confirm.open', { name: other })}
      </button>
      {!online && (
        <p className="m-0 mt-1.5 text-center text-[0.8125rem] text-muted">{t('confirm.offline')}</p>
      )}
      {!open && decisions.notice}
      <button
        type="button"
        onClick={() => setNotQuite(true)}
        className="mt-2 min-h-12 w-full rounded-control border border-line-strong bg-card font-bold text-fg"
      >
        {t('confirm.notQuite')}
      </button>

      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setLost(false);
        }}
        tone="pri"
        title={t('confirm.title', { name: other })}
        confirm={lost ? t('common.tryAgain') : t('confirm.confirm')}
        cancel={t('confirm.notYet')}
        busy={confirm.isPending}
        disabled={!online || decisions.wait > 0}
        error={
          lost ? (
            <p className="m-0 mt-3 text-[0.875rem]">{t('common.lostAnswer')}</p>
          ) : (
            decisions.notice
          )
        }
        onConfirm={() => {
          setLost(false);
          confirm.mutate();
        }}
      >
        <p className="m-0">{t('confirm.body')}</p>
        <dl className="m-0 mt-3 divide-y divide-line">
          <div className={row}>
            <dt>{t('confirm.held')}</dt>
            <dd className="m-0 font-semibold tabular-nums">
              {points(task.points)} pts · ₱{points(task.points)}
            </dd>
          </div>
          <div className={row}>
            <dt>{t('confirm.fee')}</dt>
            <dd className="m-0 tabular-nums">{points(task.fee)} pts</dd>
          </div>
          <div className={row}>
            <dt className="font-bold">{t('confirm.receives', { name: other })}</dt>
            <dd className="m-0 font-bold tabular-nums">
              {points(task.worker_receives)} pts · ₱{points(task.worker_receives)}
            </dd>
          </div>
        </dl>
      </ConfirmDialog>

      <ConfirmDialog
        open={hold}
        onOpenChange={setHold}
        tone="pri"
        title={t('confirm.holdTitle')}
        confirm={t('common.ok')}
        onConfirm={() => setHold(false)}
      >
        <p className="m-0">{t('confirm.hold')}</p>
      </ConfirmDialog>

      <Sheet open={notQuite} onOpenChange={setNotQuite}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
          <SheetTitle className="m-0 text-[1.125rem] font-bold">
            {t('confirm.notQuiteTitle')}
          </SheetTitle>
          <SheetDescription className="m-0 mt-1 text-[0.9375rem] text-fg">
            {t('confirm.notQuiteBody', { name: other })}
          </SheetDescription>
          <Link to={`/tasks/${task.ulid}/chat`} className={cn(primaryButton, 'mt-4')}>
            {t('confirm.message', { name: other })}
          </Link>
          {task.auto_release_at && (
            <p className="m-0 mt-2 text-[0.875rem] text-muted">
              <Trans
                i18nKey="confirm.clock"
                values={{ name: other, when: sentAt(task.auto_release_at) }}
                components={{ time: <time dateTime={task.auto_release_at} /> }}
              />
            </p>
          )}
          {until && (
            <>
              <Link
                to={`/tasks/${task.ulid}/problem`}
                className="mt-4 flex min-h-12 w-full items-center justify-center rounded-control border border-line-strong bg-card font-bold text-bad-ink"
              >
                {t('confirm.report')}
              </Link>
              <p className="m-0 mt-1 text-center text-[0.8125rem] text-muted">
                {t('confirm.reportNote', { points: points(task.points), when: sentAt(until) })}
              </p>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
