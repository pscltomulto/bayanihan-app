import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, MapPin, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ToastState } from '@/components/shell/Toast';
import { sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { Avatar } from '@/components/Avatar';
import { useDecisionWait } from '@/components/forms/useDecisionWait';
import { Photos } from '@/screens/task/TaskParts';
import { taskQuery } from '@/tasks/detail';
import { firstName, points } from '@/tasks/format';
import { badge, TrustChips } from '@/tasks/TaskCard';
import { isPosterTask, type Applicant } from '@/tasks/types';
import { Questions } from './Questions';

type Refusal = 'withdrew' | 'unavailable' | 'already' | 'deadline' | 'review';

const refusals: Record<string, Refusal> = {
  APPLICATION_NOT_PENDING: 'withdrew',
  WORKER_UNAVAILABLE: 'unavailable',
  INVALID_TRANSITION: 'already',
  DEADLINE_PASSED: 'deadline',
  TASK_UNDER_REVIEW: 'review',
};

export function PosterView({
  applicant,
  taskUlid,
  onPhotoExpired,
}: {
  applicant: Applicant;
  taskUlid: string | null;
  onPhotoExpired: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const decisions = useDecisionWait();
  const task = useQuery({ ...taskQuery(taskUlid ?? '', null), enabled: !!taskUlid });
  const poster = task.data && isPosterTask(task.data) ? task.data : null;
  const [sheet, setSheet] = useState(false);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [starNote, setStarNote] = useState<string | null>(null);
  // Signed photo links expire; one reload a minute renews them without looping on a broken one.
  const reloadedAt = useRef(0);

  const name = applicant.worker?.display_name ?? '';
  const first = firstName(name);
  const pending = applicant.status === 'pending';
  const canPick = pending && poster?.status === 'open';

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['application', applicant.ulid] });
    if (taskUlid) {
      void client.invalidateQueries({ queryKey: ['applicants', taskUlid] });
      void client.invalidateQueries({ queryKey: ['task', taskUlid] });
    }
    void client.invalidateQueries({ queryKey: ['my-tasks'] });
  };

  const star = useMutation({
    mutationFn: () =>
      api<{ data: { shortlisted: boolean } }>(
        `/applications/${encodeURIComponent(applicant.ulid)}/shortlist`,
        { method: 'POST', body: { shortlisted: !applicant.shortlisted } },
      ),
    onSuccess: (answer) => {
      client.setQueryData(['application', applicant.ulid], {
        ...applicant,
        shortlisted: answer.data.shortlisted,
      });
      setStarNote(answer.data.shortlisted ? t('applicants.starredNote', { name }) : null);
      if (taskUlid) void client.invalidateQueries({ queryKey: ['applicants', taskUlid] });
    },
    onError: (error) => {
      if (isApiError(error, 'TOO_MANY_REQUESTS')) return decisions.refuse(error);
      if (isApiError(error, 'LIMIT_REACHED')) {
        const max = (error.errors as { max?: number } | undefined)?.max ?? 5;
        setStarNote(t('applicants.starLimit', { max }));
      }
    },
  });

  const [lost, setLost] = useState(false);
  const pick = useMutation({
    mutationFn: () =>
      api(`/applications/${encodeURIComponent(applicant.ulid)}/accept`, { method: 'POST' }),
    onSuccess: () => {
      setSheet(false);
      refresh();
      const toast: ToastState = { toast: t('applicant.picked', { name: first }) };
      void navigate(`/tasks/${taskUlid}`, { state: toast });
    },
    onError: (error) => {
      if (isApiError(error, 'TOO_MANY_REQUESTS')) return decisions.refuse(error);
      if (isApiError(error) && error.kind === 'network') return setLost(true);
      setSheet(false);
      const code = isApiError(error) ? error.code : null;
      if (code && refusals[code]) setRefused(refusals[code]);
      refresh();
    },
  });

  const others = Math.max(0, (poster?.applicant_count ?? 1) - 1);

  return (
    <div className="px-4 pb-6 lg:px-6">
      <section className="flex items-start gap-3 rounded-card border border-line bg-card p-3">
        <Avatar name={name} photo={applicant.worker?.photo_url ?? null} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[1.125rem] font-bold">{name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted">
            {applicant.worker && <TrustChips user={applicant.worker} />}
            {applicant.worker && (
              <span>{t('applicants.tasksDone', { count: applicant.worker.tasks_done })}</span>
            )}
            {!pending && (
              <span className={cn(badge, 'bg-soft text-muted')}>
                {applicant.status === 'withdrawn'
                  ? t('applicant.withdrawn')
                  : t('applicant.notPicked')}
              </span>
            )}
          </div>
          {applicant.worker && (
            <Link
              to={`/users/${applicant.worker.ulid}`}
              className="mt-1 inline-flex min-h-11 items-center font-bold text-pri-ink"
            >
              {t('applicant.profile')}
            </Link>
          )}
        </div>
        {pending && (
          <button
            type="button"
            aria-label={t('applicants.star', { name })}
            aria-pressed={applicant.shortlisted}
            disabled={!online || star.isPending || decisions.wait > 0}
            onClick={() => star.mutate()}
            className="-m-2 grid size-11 flex-none place-items-center rounded-full text-muted aria-pressed:text-[#D97706] disabled:opacity-50"
          >
            <Star
              size={22}
              aria-hidden="true"
              className={cn(applicant.shortlisted && 'fill-[#D97706]')}
            />
          </button>
        )}
      </section>
      <p role="status" className="m-0 mt-2 min-h-5 text-[0.8125rem] text-muted">
        {starNote}
      </p>
      {decisions.notice}

      <ul className="m-0 mt-2 grid list-none gap-1 p-0 text-[0.9375rem]">
        {poster && (
          <li>
            {t('applicants.inCategory', {
              count: applicant.category_done,
              category: poster.category.label,
            })}
          </li>
        )}
        {applicant.distance_band && (
          <li className="flex items-center gap-1.5">
            <MapPin size={16} aria-hidden="true" className="text-muted" />
            {t(`applicants.band.${applicant.distance_band}`)}
          </li>
        )}
        <li className="flex items-center gap-1.5">
          <Clock size={16} aria-hidden="true" className="text-muted" />
          {t('applicant.canStart', { when: sentAt(applicant.earliest_start_at) })}
        </li>
      </ul>

      <p className="m-0 mt-3 text-[0.9375rem] break-words whitespace-pre-line">
        {applicant.note ? `“${applicant.note}”` : t('applicant.noNote')}
      </p>

      {applicant.photos.length > 0 && (
        <section aria-labelledby="past-work" className="mt-4">
          <h2 id="past-work" className="m-0 mb-2 text-base font-semibold">
            {t('applicant.pastWork')}
          </h2>
          <Photos
            photos={applicant.photos}
            label="applicant.photo"
            onBroken={() => {
              if (Date.now() - reloadedAt.current < 60_000) return;
              reloadedAt.current = Date.now();
              onPhotoExpired();
            }}
          />
        </section>
      )}

      <Questions
        application={applicant.ulid}
        side="poster"
        other={first}
        open={pending && poster?.status !== 'assigned'}
      />

      {canPick && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-6 bg-bg/95 py-2 lg:static lg:max-w-80 lg:bg-transparent">
          {!online && (
            <p className="m-0 mb-2 text-[0.875rem] text-muted">{t('applicant.offline')}</p>
          )}
          <button
            type="button"
            className={primaryButton}
            disabled={!online || decisions.wait > 0}
            onClick={() => setSheet(true)}
          >
            {t('applicant.pick', { name: first })}
          </button>
        </div>
      )}

      {poster && (
        <ConfirmDialog
          open={sheet}
          onOpenChange={(next) => {
            setSheet(next);
            if (!next) setLost(false);
          }}
          tone="pri"
          title={t('applicant.pickTitle', { name })}
          confirm={lost ? t('common.tryAgain') : t('applicant.pickConfirm', { name: first })}
          cancel={t('applicant.notYet')}
          busy={pick.isPending}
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
            pick.mutate();
          }}
        >
          <p className="m-0 font-semibold">
            {t('applicant.canStart', { when: sentAt(applicant.earliest_start_at) })}
          </p>
          <ul className="m-0 mt-2 grid list-disc gap-1.5 pl-5">
            <li>{t('applicant.pin', { name: first })}</li>
            <li>{t('applicant.others', { count: others })}</li>
            <li>
              {t('applicant.money', {
                points: points(poster.points),
                name: first,
                receives: points(poster.worker_receives),
                fee: points(poster.fee),
              })}
            </li>
            <li>{t('applicant.again', { name: first })}</li>
          </ul>
        </ConfirmDialog>
      )}

      <ConfirmDialog
        open={refused !== null}
        onOpenChange={(open) => !open && setRefused(null)}
        tone="pri"
        title={refused ? t(`applicant.${refused}Title`, { name: first }) : ''}
        confirm={refused === 'already' ? t('applicants.openTask') : t('applicant.backToApplicants')}
        cancel={t('common.ok')}
        onConfirm={() =>
          void navigate(
            refused === 'already' ? `/tasks/${taskUlid}` : `/tasks/${taskUlid}/applicants`,
          )
        }
      >
        <p className="m-0">{refused ? t(`applicant.${refused}`, { name: first }) : null}</p>
      </ConfirmDialog>
    </div>
  );
}
