import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, SearchX } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { isApiError, type ApiError } from '@/api/errors';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { clock, sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { field } from '@/screens/post/StepWhat';
import { Refused } from '@/screens/task/TaskScreen';
import { applicationQuery, isMine } from '@/tasks/applications';
import { taskQuery } from '@/tasks/detail';
import { deadlineLong } from '@/tasks/format';
import { badge, Money } from '@/tasks/TaskCard';
import type { MyApplication } from '@/tasks/types';
import { PosterView } from './PosterView';
import { pollEveryMs, Questions } from './Questions';

const quiet =
  'flex min-h-12 w-full items-center justify-center rounded-control border border-line-strong bg-card px-4 text-[0.9375rem] font-bold disabled:opacity-50';

const tones: Record<MyApplication['status'], string> = {
  pending: 'bg-pri-soft text-pri-ink',
  accepted: 'bg-ok-soft text-ok-ink',
  not_selected: 'bg-soft text-muted',
  withdrawn: 'bg-soft text-muted',
  expired: 'bg-soft text-muted',
  released: 'bg-soft text-muted',
};

function Worker({ application, updatedAt }: { application: MyApplication; updatedAt: number }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const task = useQuery(taskQuery(application.task.ulid, null));
  const poster = task.data?.poster.display_name ?? '';
  const first = poster.split(' ')[0] ?? poster;
  const [dialog, setDialog] = useState<'withdraw' | 'drop' | 'started' | null>(null);
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<ApiError | null>(null);
  const waiting = failure?.code === 'TOO_MANY_REQUESTS' ? failure : null;
  const until = useMemo(() => (waiting ? deadlineIn(waiting.retryAfter ?? 60) : null), [waiting]);
  const wait = useCountdown(until);
  const toTask = `/tasks/${application.task.ulid}`;

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['application', application.ulid] });
    void client.invalidateQueries({ queryKey: ['task', application.task.ulid] });
    void client.invalidateQueries({ queryKey: ['my-applications'] });
    void client.invalidateQueries({ queryKey: ['my-jobs'] });
  };
  const close = () => {
    setDialog(null);
    setFailure(null);
  };

  const withdraw = useMutation({
    mutationFn: () =>
      api(`/applications/${encodeURIComponent(application.ulid)}`, { method: 'DELETE' }),
    onSuccess: () => {
      close();
      refresh();
      const toast: ToastState = { toast: t('application.withdrawn') };
      void navigate('.', { replace: true, state: toast });
    },
    onError: (error) => {
      if (!isApiError(error)) return;
      const status = (error.errors as { status?: string }).status;
      if (error.code === 'APPLICATION_NOT_PENDING' && status === 'accepted') {
        close();
        refresh();
        const toast: ToastState = { toast: t('application.justPicked') };
        void navigate(toTask, { state: toast });
        return;
      }
      if (error.code === 'APPLICATION_NOT_PENDING') {
        close();
        refresh();
        return;
      }
      setFailure(error);
    },
  });

  const dropOut = useMutation({
    mutationFn: () =>
      api<{ data: MyApplication }>(`/tasks/${encodeURIComponent(application.task.ulid)}/withdraw`, {
        method: 'POST',
        body: reason.trim() ? { reason: reason.trim() } : {},
      }),
    onSuccess: (answer) => {
      close();
      client.setQueryData(applicationQuery(application.ulid).queryKey, answer.data);
      refresh();
      const toast: ToastState = { toast: t('application.dropped', { name: first }) };
      void navigate('.', { replace: true, state: toast });
    },
    onError: (error) => {
      if (!isApiError(error)) return;
      if (error.code === 'INVALID_TRANSITION') {
        refresh();
        setFailure(null);
        setDialog('started');
        return;
      }
      setFailure(error);
    },
  });

  const status = application.status;
  const note: Partial<Record<MyApplication['status'], string>> = {
    accepted: t('application.startBy', { when: deadlineLong(application.task.deadline_at) }),
    not_selected: t('application.notPicked'),
    expired: t('application.expired'),
    withdrawn: t('application.withdrawnNote'),
    released: t('application.releasedNote'),
  };
  const failureText = waiting ? (
    <RetryNotice seconds={wait} deadline={until} className="mt-3">
      {(left) => <Trans i18nKey="application.withdrawTooMany" components={{ time: <>{left}</> }} />}
    </RetryNotice>
  ) : failure ? (
    <p className="m-0 mt-3 text-[0.875rem] font-semibold text-bad-ink">{t('application.error')}</p>
  ) : null;

  return (
    <div className="px-4 pb-6 lg:px-6">
      <OfflineBanner
        lead={t('offline.lead')}
        className="mx-0"
        message={t('application.offline', { time: clock(updatedAt) })}
      />
      <section className="rounded-card border border-line bg-card p-3">
        <h2 className="m-0 text-base leading-[1.3] font-semibold">
          <Link to={toTask} className="text-fg">
            {application.task.title}
          </Link>
        </h2>
        <Money value={application.task.points} className="mt-1 text-[0.9375rem]" />
        <p className="m-0 mt-1 text-[0.875rem] text-muted">
          {t('application.doneBy', {
            when: deadlineLong(application.task.deadline_at),
            poster,
          })}
        </p>
        <p className="m-0 mt-2 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted">
          <span className={cn(badge, tones[status])}>{t(`application.status.${status}`)}</span>
          <span>
            {status === 'pending' && task.data
              ? t('application.applied', { count: task.data.applicant_count })
              : note[status]}
          </span>
        </p>
      </section>

      <section aria-labelledby="sent-title" className="mt-5">
        <h2 id="sent-title" className="m-0 text-section">
          {t('application.sent')}
        </h2>
        <p className="m-0 mt-2 text-[0.9375rem] break-words">
          {application.note ? `“${application.note}”` : t('application.noNote')}
        </p>
        <p className="m-0 mt-1 text-[0.8125rem] text-muted">
          {t('application.startAt', { when: sentAt(application.earliest_start_at) })}
        </p>
        {application.photos.length > 0 && (
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
            {application.photos.map((photo) => (
              <li key={photo.sort} className="size-20 overflow-hidden rounded-control bg-soft">
                <img src={photo.url} alt="" className="size-20 object-cover" />
              </li>
            ))}
          </ul>
        )}
      </section>

      {status === 'expired' && (
        <p className="m-0 mt-5 rounded-card bg-soft p-3 text-[0.9375rem]">
          {t('application.expiredNote')}
        </p>
      )}

      {(status === 'pending' || status === 'accepted') && (
        <Questions
          application={application.ulid}
          side="worker"
          other={first}
          open={status === 'pending'}
        />
      )}

      <div className="mt-6 grid gap-2 lg:max-w-80">
        {status === 'accepted' && (
          <>
            <Link to={toTask} className={stateButton}>
              {t('application.openTask')}
            </Link>
            <button
              type="button"
              disabled={!online}
              onClick={() => setDialog('drop')}
              className={cn(quiet, 'text-bad-ink')}
            >
              {t('application.dropOut')}
            </button>
          </>
        )}
        {status === 'pending' && (
          <button
            type="button"
            disabled={!online}
            onClick={() => setDialog('withdraw')}
            className={cn(quiet, 'text-bad-ink')}
          >
            {t('application.withdraw')}
          </button>
        )}
      </div>

      <ConfirmDialog
        open={dialog === 'withdraw'}
        onOpenChange={(open) => !open && close()}
        title={t('application.withdrawTitle')}
        confirm={t('application.withdrawConfirm')}
        cancel={t('application.keep')}
        busy={withdraw.isPending}
        disabled={withdraw.isPending || wait > 0}
        error={failureText}
        onConfirm={() => withdraw.mutate()}
      >
        <p className="m-0">{t('application.withdrawBody', { name: first })}</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'drop'}
        onOpenChange={(open) => !open && close()}
        title={t('application.dropTitle')}
        confirm={t('application.dropConfirm')}
        cancel={t('application.stay')}
        busy={dropOut.isPending}
        disabled={dropOut.isPending || wait > 0}
        error={failureText}
        onConfirm={() => dropOut.mutate()}
      >
        <p className="m-0">{t('application.dropBack', { name: first })}</p>
        <p className="m-0 mt-2 font-semibold">{t('application.dropStanding')}</p>
        <p className="m-0 mt-2">{t('application.dropNoReapply')}</p>
        <label htmlFor="drop-reason" className="mt-3 block text-[0.875rem] font-semibold">
          {t('application.dropReason')}
        </label>
        <textarea
          id="drop-reason"
          rows={2}
          maxLength={255}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className={cn(field, 'resize-none')}
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'started'}
        onOpenChange={(open) => !open && close()}
        title={t('application.startedTitle')}
        confirm={t('application.openTaskOnly')}
        cancel={t('application.keep')}
        tone="pri"
        onConfirm={() => void navigate(toTask)}
      >
        <p className="m-0">{t('application.started', { name: first })}</p>
      </ConfirmDialog>
    </div>
  );
}

export default function ApplicationScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const [search] = useSearchParams();
  const view = useQuery({
    ...applicationQuery(ulid),
    // A pick sends nothing live (API gap N4), so a waiting application checks every 15 s.
    refetchInterval: (query) => {
      const data = query.state.data;
      return data && isMine(data) && data.status === 'pending' ? pollEveryMs : false;
    },
  });
  const data = view.data;
  const taskUlid = search.get('task');
  const poster = data && !isMine(data);

  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
      <SubBar
        title={poster ? t('applicant.title') : t('application.title')}
        fallback={poster && taskUlid ? `/tasks/${taskUlid}/applicants` : '/my-tasks?tab=applied'}
      />
      {data && isMine(data) ? (
        <Worker application={data} updatedAt={view.dataUpdatedAt} />
      ) : data ? (
        <PosterView
          applicant={data}
          taskUlid={taskUlid && /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(taskUlid) ? taskUlid : null}
          onPhotoExpired={() => void view.refetch()}
        />
      ) : view.isError ? (
        isApiError(view.error, 'NOT_FOUND') ? (
          <StateBlock
            tone="neutral"
            icon={<SearchX size={28} aria-hidden="true" />}
            title={t('application.goneTitle')}
          >
            <p className={stateText}>{t('application.gone')}</p>
            <Link to="/my-tasks?tab=applied" className={stateOutline}>
              {t('detail.myTasks')}
            </Link>
          </StateBlock>
        ) : isApiError(view.error, 'TOO_MANY_REQUESTS') ? (
          <Refused error={view.error} onRetry={() => void view.refetch()} />
        ) : (
          <StateBlock
            tone="bad"
            icon={<CircleAlert size={28} aria-hidden="true" />}
            title={t('application.error')}
          >
            <button type="button" className={stateButton} onClick={() => void view.refetch()}>
              {t('common.tryAgain')}
            </button>
          </StateBlock>
        )
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('application.loading')}
        </p>
      )}
    </div>
  );
}
