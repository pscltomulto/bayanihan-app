import { useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DropdownMenu } from 'radix-ui';
import { Ellipsis } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ToastState } from '@/components/shell/Toast';
import { sentAt } from '@/lib/format';
import { useNowUntil } from '@/lib/useNowUntil';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { refreshTaskViews } from '@/realtime/useTaskChannel';
import { useDecisionWait } from '@/components/forms/useDecisionWait';
import { points } from '@/tasks/format';
import { problemUntil } from '@/screens/trust/problemWindow';
import { ReportSheet, reportToast, type ReportTarget } from '@/screens/trust/Report';
import { SomethingWrong } from '@/screens/trust/SomethingWrong';
import type { PartyTask } from './WorkView';

type Dialog = 'ask' | 'agree' | 'noStart' | 'started' | null;
type Call = 'ask' | 'agree' | 'withdraw' | 'noStart';

const at = (iso: string) => ({
  values: { when: sentAt(iso) },
  components: { time: <time dateTime={iso} /> },
});

function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="m-0 mb-3 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
      {children}
    </p>
  );
}

// Cancelling an assigned task nobody started: ask from ⋯, answer from the banner (decision 0007).
export function CancelWork({ task, other }: { task: PartyTask; other: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const decisions = useDecisionWait('work.tooMany');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState<ReactNode>(null);
  const [lost, setLost] = useState(false);
  const poster = task.my_role === 'poster';
  const me = task.my_role;
  const request = task.cancel_request;
  const noStartAt = poster && 'no_start_cancel_at' in task ? task.no_start_cancel_at : null;
  const now = useNowUntil(
    request?.cooldown_until ? Date.parse(request.cooldown_until) : null,
    noStartAt ? Date.parse(noStartAt) : null,
    task.auto_release_at ? Date.parse(task.auto_release_at) : null,
  );
  const until = problemUntil(task, now);
  const [wrong, setWrong] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const assigned = task.status === 'assigned';
  const mine = assigned && request?.requested_by === me;
  const theirs = assigned && !!request?.requested_by && request.requested_by !== me;
  const cooldown =
    request?.cooldown_until && Date.parse(request.cooldown_until) > now
      ? request.cooldown_until
      : null;
  const noStartOpen = !!noStartAt && Date.parse(noStartAt) <= now;

  const close = (open: boolean) => {
    if (open) return;
    setDialog(null);
    setLost(false);
  };
  const lostNotice = lost ? (
    <p className="m-0 mt-3 text-[0.875rem]">{t('common.lostAnswer')}</p>
  ) : null;

  const call = useMutation({
    mutationFn: (kind: Call) => {
      const base = `/tasks/${encodeURIComponent(task.ulid)}`;
      if (kind === 'ask') return api(`${base}/cancel-request`, { method: 'POST' });
      if (kind === 'agree') return api(`${base}/cancel-request/accept`, { method: 'POST' });
      if (kind === 'withdraw') return api(`${base}/cancel-request`, { method: 'DELETE' });
      return api(`${base}/cancel`, { method: 'POST' });
    },
    onSuccess: (_, kind) => {
      setDialog(null);
      setLost(false);
      refreshTaskViews(client, task.ulid);
      void client.invalidateQueries({ queryKey: ['wallet'] });
      if (kind === 'withdraw') {
        setNotice(mine ? t('cancelWork.withdrawn') : t('cancelWork.kept', { name: other }));
      } else if (kind === 'agree' || kind === 'noStart') {
        if (poster) {
          const toast: ToastState = { toast: t('cancelWork.cancelled') };
          void navigate('.', { replace: true, state: toast });
        }
      } else setNotice(null);
    },
    onError: (error, kind) => {
      if (isApiError(error, 'TOO_MANY_REQUESTS')) return decisions.refuse(error);
      if (kind !== 'withdraw' && isApiError(error) && error.kind === 'network') {
        return setLost(true);
      }
      setDialog(null);
      setLost(false);
      refreshTaskViews(client, task.ulid);
      if (!isApiError(error)) return;
      const errors = error.errors as Record<string, string | undefined>;
      if (error.kind === 'network') {
        setNotice(t('common.lostAnswer'));
      } else if (error.code === 'CANCEL_REQUEST_PENDING' && errors.requested_by === me) {
        // My own request is the one pending: an earlier ask whose answer was lost did land.
        setNotice(null);
      } else if (error.code === 'CANCEL_REQUEST_PENDING') {
        setNotice(t('cancelWork.alreadyAsked', { name: other }));
      } else if (error.code === 'CANCEL_REQUEST_COOLDOWN' && errors.retry_at) {
        setNotice(<Trans i18nKey="cancelWork.cooldown" {...at(errors.retry_at)} />);
      } else if (error.code === 'CANCEL_NEEDS_AGREEMENT' && errors.no_start_at) {
        setNotice(
          <Trans
            i18nKey="cancelWork.needsAgreement"
            values={{ name: other, when: sentAt(errors.no_start_at) }}
            components={{ time: <time dateTime={errors.no_start_at} /> }}
          />,
        );
      } else if (error.code === 'INVALID_TRANSITION' && errors.status === 'in_progress') {
        setDialog('started');
      } else if (error.code === 'INVALID_TRANSITION') {
        setNotice(t('cancelWork.gone'));
      }
    },
  });

  const busy = call.isPending;
  const off = !online || decisions.wait > 0;
  const item =
    'flex min-h-11 cursor-pointer items-center rounded-control px-3 text-[0.9375rem] outline-none data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[highlighted]:bg-soft';
  const button = 'min-h-11 rounded-control px-3.5 text-[0.9375rem] font-bold disabled:opacity-50';

  return (
    <>
      <div className="-mt-2 -mr-2 flex justify-end">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            aria-label={t('cancelWork.more')}
            className="grid size-11 place-items-center rounded-full text-fg"
          >
            <Ellipsis size={22} aria-hidden="true" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={4}
              className="z-50 min-w-60 rounded-card border border-line bg-card p-1 text-fg shadow-soft"
            >
              {task.chat_channel && (
                <DropdownMenu.Item asChild className={item}>
                  <Link to={`/tasks/${task.ulid}/chat`}>
                    {t('cancelWork.chat', { name: other })}
                  </Link>
                </DropdownMenu.Item>
              )}
              {assigned && (
                <DropdownMenu.Item
                  disabled={off || mine || theirs || !!cooldown}
                  onSelect={() => setDialog('ask')}
                  className={item}
                >
                  {t('cancelWork.ask', { name: other })}
                </DropdownMenu.Item>
              )}
              {assigned && poster && noStartAt && (
                <DropdownMenu.Item
                  disabled={off || !noStartOpen}
                  onSelect={() => setDialog('noStart')}
                  className={item}
                >
                  {noStartOpen
                    ? t('cancelWork.withoutWorker', { name: other })
                    : t('cancelWork.withoutFrom', { name: other, when: sentAt(noStartAt) })}
                </DropdownMenu.Item>
              )}
              {assigned && !poster && task.my_application && (
                <DropdownMenu.Item asChild className={item}>
                  <Link to={`/applications/${task.my_application.ulid}`}>
                    {t('cancelWork.dropOut')}
                  </Link>
                </DropdownMenu.Item>
              )}
              {poster && until !== false && (
                <DropdownMenu.Item asChild className={item}>
                  <Link to={`/tasks/${task.ulid}/problem`}>
                    {until
                      ? t('cancelWork.problemUntil', { when: sentAt(until) })
                      : t('cancelWork.problem')}
                  </Link>
                </DropdownMenu.Item>
              )}
              {!poster && (
                <DropdownMenu.Item onSelect={() => setWrong(true)} className={item}>
                  {t('wrong.title')}
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>

      {!poster && (
        <SomethingWrong task={task} open={wrong} onOpenChange={setWrong} onReport={setReport} />
      )}
      <ReportSheet
        report={report}
        onOpenChange={(open) => !open && setReport(null)}
        onSent={(sent) =>
          void navigate('.', { replace: true, state: { toast: reportToast(t, sent) } })
        }
      />
      {notice && <Notice>{notice}</Notice>}
      {!dialog && decisions.notice}
      {!online && (mine || theirs) && (
        <p role="status" className="m-0 mb-2 text-[0.875rem] text-fg">
          {t('cancelWork.offline')}
        </p>
      )}

      {mine && request?.requested_at && (
        <section
          aria-label={t('cancelWork.pendingTitle', { name: other })}
          className="mb-3 rounded-card border border-line bg-card px-3 py-2.5"
        >
          <h2 className="m-0 text-[0.9375rem] font-bold">
            {t('cancelWork.pendingTitle', { name: other })}
          </h2>
          <p className="m-0 mt-1 text-[0.875rem]">
            <Trans
              i18nKey="cancelWork.pending"
              values={{ name: other, when: sentAt(request.requested_at) }}
              components={{ time: <time dateTime={request.requested_at} /> }}
            />
          </p>
          <button
            type="button"
            disabled={off || busy}
            onClick={() => call.mutate('withdraw')}
            className={cn(button, 'mt-2 border border-line-strong bg-card text-fg')}
          >
            {t('cancelWork.withdraw')}
          </button>
        </section>
      )}

      {theirs && request?.requested_at && (
        <section
          aria-label={t('cancelWork.askedTitle', { name: other })}
          className="mb-3 rounded-card border border-warn bg-warn-soft px-3 py-2.5 text-warn-ink"
        >
          <h2 className="m-0 text-[0.9375rem] font-bold">
            {t('cancelWork.askedTitle', { name: other })}
          </h2>
          <p className="m-0 mt-1 text-[0.875rem]">
            <Trans
              i18nKey={poster ? 'cancelWork.askedPoster' : 'cancelWork.askedWorker'}
              values={{
                name: other,
                when: sentAt(request.requested_at),
                points: points(task.points),
              }}
              components={{ time: <time dateTime={request.requested_at} /> }}
            />
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={off || busy}
              onClick={() => call.mutate('withdraw')}
              className={cn(button, 'border border-line-strong bg-card text-fg')}
            >
              {t('cancelWork.keep')}
            </button>
            <button
              type="button"
              disabled={off || busy}
              onClick={() => setDialog('agree')}
              className={cn(button, 'bg-bad text-bad-fg')}
            >
              {t('cancelWork.agree')}
            </button>
          </div>
        </section>
      )}

      {assigned && cooldown && !mine && !theirs && (
        <Notice>
          <Trans i18nKey="cancelWork.cooldown" {...at(cooldown)} />
        </Notice>
      )}

      <ConfirmDialog
        open={dialog === 'ask'}
        onOpenChange={close}
        title={t('cancelWork.askTitle', { name: other })}
        confirm={lost ? t('common.tryAgain') : t('cancelWork.askConfirm')}
        cancel={t('cancelWork.keepTask')}
        busy={busy}
        disabled={off}
        error={lostNotice ?? decisions.notice}
        onConfirm={() => {
          setLost(false);
          call.mutate('ask');
        }}
      >
        <ul className="m-0 grid list-disc gap-1.5 pl-5">
          <li>
            {poster
              ? t('cancelWork.askPoster', { name: other, points: points(task.points) })
              : t('cancelWork.askWorker', { name: other })}
          </li>
          <li className={cn(poster && 'font-semibold')}>
            {poster ? t('cancelWork.askPosterStanding') : t('cancelWork.askWorkerStanding')}
          </li>
          <li>{t('cancelWork.askCooldown', { name: other })}</li>
        </ul>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'agree'}
        onOpenChange={close}
        title={t('cancelWork.agreeTitle')}
        confirm={lost ? t('common.tryAgain') : t('cancelWork.agree')}
        cancel={t('cancelWork.keepTask')}
        busy={busy}
        disabled={off}
        error={lostNotice ?? decisions.notice}
        onConfirm={() => {
          setLost(false);
          call.mutate('agree');
        }}
      >
        <p className="m-0">
          {poster
            ? t('cancelWork.agreePoster', { name: other, points: points(task.points) })
            : t('cancelWork.agreeWorker', { name: other })}
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'noStart'}
        onOpenChange={close}
        title={t('cancelWork.noStartTitle', { name: other })}
        confirm={lost ? t('common.tryAgain') : t('cancelWork.noStartConfirm')}
        cancel={t('cancelWork.keepTask')}
        busy={busy}
        disabled={off}
        error={lostNotice ?? decisions.notice}
        onConfirm={() => {
          setLost(false);
          call.mutate('noStart');
        }}
      >
        <p className="m-0">{t('cancelWork.noStart', { name: other })}</p>
        <ul className="m-0 mt-2 grid list-disc gap-1.5 pl-5">
          <li>{t('cancelWork.noStartStanding')}</li>
          <li>{t('cancelWork.noStartTold', { name: other })}</li>
        </ul>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'started'}
        onOpenChange={close}
        tone="pri"
        title={t('cancelWork.startedTitle', { name: other })}
        confirm={t('common.ok')}
        onConfirm={() => setDialog(null)}
      >
        <p className="m-0">{t('cancelWork.started')}</p>
      </ConfirmDialog>
    </>
  );
}
