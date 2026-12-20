import { useRef } from 'react';
import { Check, Clock, ExternalLink, Lock, MapPin, TriangleAlert } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/Avatar';
import { deadlineLong, firstName, points } from '@/tasks/format';
import { Money, TrustChips } from '@/tasks/TaskCard';
import type { PosterTask, TaskStatus, UserBlock, WorkerTask } from '@/tasks/types';
import { CancelWork } from './CancelWork';
import { AutoRelease } from './Checking';
import { DecidedNote, DisputeNote } from '@/screens/trust/DisputeNote';
import { PaidSheet, RatingCard } from './Rating';
import { Photos } from './TaskParts';
import { WorkDock } from './WorkDock';

export type PartyTask = PosterTask | WorkerTask;

const steps = ['picked', 'started', 'sent', 'paid'] as const;
const stepOf: Partial<Record<TaskStatus, number>> = {
  assigned: 0,
  in_progress: 1,
  proof_submitted: 2,
  disputed: 2,
  completed: 3,
};

function meters(value: number) {
  return value < 1000 ? `${Math.round(value)} m` : `${(value / 1000).toFixed(1)} km`;
}

const time = (iso: string) => <time dateTime={iso} />;

function StepBar({ status }: { status: TaskStatus }) {
  const { t } = useTranslation();
  const at = stepOf[status];
  if (at === undefined) return null;
  return (
    <ol aria-label={t('work.steps')} className="m-0 mb-3 grid list-none grid-cols-4 gap-1 p-0">
      {steps.map((step, index) => {
        const done = index < at || (index === at && status === 'completed');
        const now = index === at && !done;
        return (
          <li
            key={step}
            aria-current={now ? 'step' : undefined}
            className="grid justify-items-center gap-1 text-center"
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid size-7 place-items-center rounded-full border-2 text-[0.8125rem] font-bold',
                done && 'border-pri bg-pri text-on-pri',
                now && 'border-pri bg-card text-pri-ink',
                !done && !now && 'border-line-strong bg-card text-muted',
              )}
            >
              {done ? <Check size={14} /> : index + 1}
            </span>
            <span
              className={cn('text-[0.75rem] leading-4', now ? 'font-bold text-fg' : 'text-muted')}
            >
              {t(`work.step.${step}`)}
              <span className="sr-only"> ({done ? t('work.done') : now ? t('work.now') : ''})</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Person({ label, user }: { label: string; user: UserBlock | null }) {
  if (!user) return null;
  const name = user.display_name ?? '';
  return (
    <section className="mb-3 flex items-center gap-3 rounded-card border border-line bg-card px-3 py-2.5">
      <Avatar name={name} photo={user.photo_url} />
      <div className="min-w-0">
        <p className="m-0 text-[0.8125rem] text-muted">{label}</p>
        <p className="m-0 font-semibold">
          <Link to={`/users/${user.ulid}`} className="text-fg">
            {name}
          </Link>
        </p>
        <div className="mt-0.5 flex flex-wrap gap-1.5 text-[0.8125rem] text-muted">
          <TrustChips user={user} />
        </div>
      </div>
    </section>
  );
}

// The pin is drawn only from `location`, which the API sends to the two parties until it hides it.
function ExactSpot({ task, other }: { task: PartyTask; other: string }) {
  const { t } = useTranslation();
  const location = task.location;
  if (!location) {
    return (
      <section className="mb-3 rounded-card border border-line bg-card px-3 py-2.5">
        <p className="m-0 flex items-center gap-1.5 font-semibold">
          <MapPin size={16} aria-hidden="true" />
          {t('work.hiddenArea', { place: task.barangay.name })}
        </p>
        {task.status !== 'cancelled' && (
          <p className="m-0 mt-1 text-[0.875rem] text-muted">{t('work.hidden')}</p>
        )}
      </section>
    );
  }
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${Number(location.lat).toFixed(6)},${Number(location.lng).toFixed(6)}`;
  return (
    <section
      aria-labelledby="exact-spot"
      className="mb-3 rounded-card border border-line bg-card px-3 py-2.5"
    >
      <h3 id="exact-spot" className="m-0 text-[0.8125rem] font-bold text-muted">
        {t('work.exactTitle')}
      </h3>
      {location.landmark && (
        <p className="m-0 mt-1 text-[0.9375rem] font-semibold">{location.landmark}</p>
      )}
      {location.address_text && (
        <p className="m-0 mt-0.5 text-[0.875rem]">{location.address_text}</p>
      )}
      <p className="m-0 mt-1 flex items-start gap-1.5 text-[0.8125rem] text-muted">
        <Lock size={14} aria-hidden="true" className="mt-0.5 flex-none" />
        {t('work.onlyYouAnd', { name: other })}
      </p>
      {task.my_role === 'worker' && (
        <>
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-control border border-line-strong px-3.5 font-bold text-pri-ink"
          >
            <ExternalLink size={16} aria-hidden="true" />
            {t('work.directions')}
          </a>
          <p className="m-0 mt-1 text-[0.75rem] text-muted">{t('work.directionsNote')}</p>
        </>
      )}
    </section>
  );
}

function Checkin({ task }: { task: PartyTask }) {
  const { t } = useTranslation();
  if (task.my_role !== 'poster' || !('checkin' in task)) return null;
  const { start_distance_m: distance, flagged } = task.checkin;
  return (
    <p
      className={cn(
        'm-0 mt-1 flex items-center gap-1.5 text-[0.875rem]',
        flagged ? 'text-warn-ink' : 'text-muted',
      )}
    >
      {flagged ? (
        <TriangleAlert size={16} aria-hidden="true" />
      ) : (
        <MapPin size={16} aria-hidden="true" />
      )}
      {distance === null ? t('work.noCheckin') : t('work.checkin', { distance: meters(distance) })}
      {flagged && distance !== null && <span className="font-bold"> · {t('work.flagged')}</span>}
    </p>
  );
}

function Report({
  task,
  other,
  onPhotoExpired,
}: {
  task: PartyTask;
  other: string;
  onPhotoExpired: () => void;
}) {
  const { t } = useTranslation();
  const work = task.work;
  if (!work || !task.proof_submitted_at) return null;
  return (
    <section className="mb-3 rounded-card border border-line bg-card px-3 py-2.5">
      <h3 className="m-0 text-[0.875rem] font-bold">
        <Trans
          i18nKey={task.my_role === 'poster' ? 'work.reportBy' : 'work.yourReport'}
          values={{ when: sentAt(task.proof_submitted_at), name: other }}
          components={{ time: time(task.proof_submitted_at) }}
        />
      </h3>
      {work.note && (
        <p className="m-0 mt-1 text-[0.9375rem] break-words whitespace-pre-line">“{work.note}”</p>
      )}
      {work.after_photos.length > 0 && (
        <div className="mt-2">
          <p className="m-0 mb-1 text-[0.8125rem] text-muted">{t('work.after')}</p>
          <Photos photos={work.after_photos} onBroken={onPhotoExpired} />
        </div>
      )}
    </section>
  );
}

function StatusNote({
  task,
  other,
  onPhotoExpired,
}: {
  task: PartyTask;
  other: string;
  onPhotoExpired: () => void;
}) {
  const { t } = useTranslation();
  const poster = task.my_role === 'poster';
  const receives = points(task.worker_receives);
  const box = 'mb-3 rounded-card bg-soft px-3 py-2.5 text-[0.9375rem]';
  if (
    task.dispute?.status === 'resolved' &&
    (task.status === 'completed' || task.status === 'cancelled')
  ) {
    return <DecidedNote task={task} />;
  }
  switch (task.status) {
    case 'assigned':
      if (!poster) return null;
      return (
        <p className={box}>
          {t('work.assignedPoster', { name: other })}
          {'no_start_cancel_at' in task && task.no_start_cancel_at && (
            <>
              {' '}
              <Trans
                i18nKey="work.noStartFrom"
                values={{ when: sentAt(task.no_start_cancel_at), name: other }}
                components={{ time: time(task.no_start_cancel_at) }}
              />
            </>
          )}
        </p>
      );
    case 'in_progress':
      return (
        <div className={box}>
          {task.started_at && (
            <p className="m-0">
              <Trans
                i18nKey={poster ? 'work.startedOn' : 'work.youStarted'}
                values={{ when: sentAt(task.started_at), name: other }}
                components={{ time: time(task.started_at) }}
              />
            </p>
          )}
          <Checkin task={task} />
          {task.work && task.work.before_photos.length > 0 && (
            <div className="mt-2">
              <p className="m-0 mb-1 text-[0.8125rem] text-muted">{t('work.before')}</p>
              <Photos photos={task.work.before_photos} onBroken={onPhotoExpired} />
            </div>
          )}
        </div>
      );
    case 'proof_submitted':
      return (
        <>
          <AutoRelease task={task} other={other} />
          <Report task={task} other={other} onPhotoExpired={onPhotoExpired} />
          {poster && (
            <div className="-mt-1 mb-3">
              <Checkin task={task} />
            </div>
          )}
          {!poster && <p className={box}>{t('work.waitingWorker', { name: other })}</p>}
        </>
      );
    case 'completed':
      return (
        <div className={box}>
          <p className="m-0">
            {task.completed_at && (
              <Trans
                i18nKey={
                  task.completed_by === 'system'
                    ? poster
                      ? 'work.autoPoster'
                      : 'work.autoWorker'
                    : poster
                      ? 'work.completedPoster'
                      : 'work.completedWorker'
                }
                values={{
                  when: sentAt(task.completed_at),
                  name: other,
                  receives,
                  fee: points(task.fee),
                }}
                components={{ time: time(task.completed_at) }}
              />
            )}
          </p>
          {!poster && task.location && (
            <p className="m-0 mt-1 text-[0.8125rem] text-muted">{t('work.locksAgain')}</p>
          )}
        </div>
      );
    case 'disputed':
      return <DisputeNote task={task} />;
    case 'cancelled':
      return (
        <div className={box}>
          <p className="m-0">
            {poster && 'cancelled_at' in task && task.cancelled_at ? (
              <Trans
                i18nKey="work.cancelledPoster"
                values={{ when: sentAt(task.cancelled_at), points: points(task.points) }}
                components={{ time: time(task.cancelled_at) }}
              />
            ) : (
              t('work.cancelledWorker', { name: other })
            )}
          </p>
          {!poster && (
            <Link to="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-pri-ink">
              {t('work.findAnother')}
            </Link>
          )}
        </div>
      );
    default:
      return null;
  }
}

export function WorkView({
  task,
  onPhotoExpired,
}: {
  task: PartyTask;
  onPhotoExpired: () => void;
}) {
  const { t } = useTranslation();
  const poster = task.my_role === 'poster';
  const otherUser = poster ? task.worker : task.poster;
  const other = firstName(otherUser?.display_name);
  // Signed photo links expire; one reload a minute renews them without looping on a broken one.
  const reloadedAt = useRef(0);
  const expired = () => {
    if (Date.now() - reloadedAt.current < 60_000) return;
    reloadedAt.current = Date.now();
    onPhotoExpired();
  };

  return (
    <div className="flex flex-1 flex-col px-4 pt-1 pb-4 has-[[data-dock]]:pb-0">
      {task.status !== 'completed' && task.status !== 'cancelled' && (
        <CancelWork task={task} other={other} />
      )}
      <p className="m-0 mb-2 text-[0.8125rem] font-bold tracking-wide text-muted uppercase">
        {poster ? t('work.yourTask') : t('work.yourJob')}
      </p>
      <StepBar status={task.status} />
      <h2 className="m-0 mb-1 text-[1.25rem] leading-7 font-bold wrap-anywhere">{task.title}</h2>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Money
          value={poster ? task.points : task.worker_receives}
          className="[&_b]:text-[1.25rem]"
        />
        <span className="text-[0.875rem] text-muted">
          {poster
            ? task.status === 'completed'
              ? t('work.paid')
              : t('work.held')
            : t('work.youReceive')}
        </span>
      </div>
      <p className="m-0 mt-1 mb-3 flex flex-wrap items-center gap-x-3 text-[0.875rem] text-muted">
        <span className="inline-flex items-center gap-1">
          <MapPin size={16} aria-hidden="true" />
          {task.barangay.name}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock size={16} aria-hidden="true" />
          {t('detail.doBy', { when: deadlineLong(task.deadline_at) })}
        </span>
      </p>
      <StatusNote task={task} other={other} onPhotoExpired={expired} />
      <Person label={poster ? t('work.yourWorker') : t('work.postedBy')} user={otherUser} />
      <RatingCard task={task} other={other} />
      <PaidSheet task={task} other={other} />
      <ExactSpot task={task} other={other} />
      <WorkDock task={task} other={other} />
    </div>
  );
}
