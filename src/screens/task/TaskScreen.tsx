import { useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  CircleAlert,
  Clock,
  Ellipsis,
  Info,
  Lock,
  MapPin,
  SearchX,
  Timer,
  Users,
} from 'lucide-react';
import { createElement, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { MapView } from '@/map/MapView';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { taskPollInterval, useTaskChannel } from '@/realtime/useTaskChannel';
import { taskQuery } from '@/tasks/detail';
import { usePosition } from '@/tasks/feed';
import { deadlineLong, distance, initials } from '@/tasks/format';
import { categoryIcon } from '@/tasks/icons';
import { badge, Money, TrustChips } from '@/tasks/TaskCard';
import { isPosterTask, type PublicTask, type TaskDetail } from '@/tasks/types';
import { useMe } from '@/auth/session';
import { TaskBar } from './TaskBar';
import {
  MoreMenu,
  ReportedChip,
  ReportSheet,
  reportToast,
  type ReportTarget,
} from '@/screens/trust/Report';
import { reportedAt } from '@/trust/reported';
import { FeeSheet, Photos } from './TaskParts';
import { WorkView, type PartyTask } from './WorkView';

// Only the public shape is accepted here, so an exact pin cannot be drawn even if one were sent (golden rule 7).
function PublicBody({
  task,
  onFeeInfo,
  feeButton,
}: {
  task: PublicTask;
  onFeeInfo: () => void;
  feeButton: React.RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation();
  const place = task.barangay.name;
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <span
          aria-hidden="true"
          className="grid size-18 place-items-center rounded-card bg-soft text-pri-ink"
        >
          {createElement(categoryIcon(task.category.icon), { size: 36 })}
        </span>
        <span className={cn(badge, 'bg-pri-soft text-pri-ink')}>{task.category.label}</span>
      </div>
      <h2 className="mt-3 mb-1 text-[1.375rem] leading-7 font-bold wrap-anywhere">{task.title}</h2>
      <Money value={task.points} className="[&_b]:text-[1.375rem]" />
      <p className="m-0 mt-1 flex items-center gap-1 text-[0.875rem] text-muted">
        <span className="min-w-0 flex-1">
          <Trans
            i18nKey="detail.receive"
            values={{ amount: task.worker_receives, fee: task.fee }}
            components={{ b: <b className="font-bold text-fg tabular-nums" /> }}
          />
        </span>
        <button
          ref={feeButton}
          type="button"
          aria-label={t('detail.feeInfo')}
          onClick={onFeeInfo}
          className="-my-2.5 -mr-2.5 grid size-11 flex-none place-items-center rounded-full text-muted"
        >
          <Info size={18} aria-hidden="true" />
        </button>
      </p>
      <div className="mt-2.5 grid gap-1 text-[0.875rem] text-muted">
        <span className="inline-flex items-center gap-1">
          <MapPin size={16} aria-hidden="true" className="flex-none" />
          {task.distance_km === null
            ? t('detail.area', { place })
            : t('detail.areaKm', { place, km: distance(task.distance_km) })}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock size={16} aria-hidden="true" className="flex-none" />
          {t('detail.doBy', { when: deadlineLong(task.deadline_at) })}
        </span>
        <span className="inline-flex items-center gap-1">
          <Users size={16} aria-hidden="true" className="flex-none" />
          {t('task.applied', { count: task.applicant_count })}
        </span>
      </div>
      <p className="my-3 text-base leading-6 wrap-anywhere whitespace-pre-line">
        {task.description}
      </p>
      {task.photos.length > 0 && <Photos photos={task.photos} />}
    </>
  );
}

function AreaNote({ task }: { task: PublicTask }) {
  const { t } = useTranslation();
  const place = task.barangay.name;
  return (
    <div className="mb-1 overflow-hidden rounded-card border border-line bg-card">
      <MapView
        className="h-32"
        tasks={[
          {
            ulid: task.ulid,
            title: task.title,
            points: task.points,
            place,
            approx_location: task.approx_location,
          },
        ]}
        center={task.approx_location}
        zoom={14}
        fallback={null}
      />
      <p className="m-0 flex items-center gap-1.5 bg-soft px-3 py-3 text-[0.875rem] font-semibold">
        <MapPin size={16} aria-hidden="true" className="flex-none text-pri-ink" />
        {t('detail.approxIn', { place })}
      </p>
      <p className="m-0 flex items-start gap-1.5 px-3 pt-2 pb-2.5 text-[0.8125rem] text-fg">
        <Lock size={14} aria-hidden="true" className="mt-0.5 flex-none" />
        {t('detail.exactHidden')}
      </p>
    </div>
  );
}

function PosterRow({ task }: { task: TaskDetail }) {
  const name = task.poster.display_name ?? '';
  return (
    <Link
      to={`/users/${task.poster.ulid}`}
      className="mt-3 flex min-h-16 items-center gap-2.5 border-t border-line py-3 text-fg"
    >
      {task.poster.photo_url ? (
        <img
          src={task.poster.photo_url}
          alt=""
          className="size-8 flex-none rounded-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-8 flex-none place-items-center rounded-full bg-soft text-[0.75rem] font-bold"
        >
          {initials(name)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <b className="block">{name}</b>
        <span className="mt-1 flex flex-wrap gap-1.5">
          <TrustChips user={task.poster} />
        </span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="flex-none text-muted" />
    </Link>
  );
}

function Skeleton() {
  return (
    <div data-testid="task-skeleton" aria-hidden="true" className="grid gap-3 px-4 pt-1">
      <span className="size-18 rounded-card bg-soft" />
      <span className="h-6 w-4/5 rounded-full bg-soft" />
      <span className="h-5 w-2/5 rounded-full bg-soft" />
      <span className="h-4 w-3/5 rounded-full bg-soft" />
      <span className="h-24 w-full rounded-card bg-soft" />
    </div>
  );
}

// After the pick the two parties get the work page; an open task still reads like Browse.
function isParty(task: TaskDetail): task is PartyTask {
  return task.my_role !== null && task.status !== 'open';
}

export function Refused({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const tooMany = isApiError(error, 'TOO_MANY_REQUESTS') ? error : null;
  const refusal = useMemo(() => (tooMany ? deadlineIn(tooMany.retryAfter ?? 60) : null), [tooMany]);
  const wait = useCountdown(refusal);

  if (isApiError(error, 'NOT_FOUND')) {
    return (
      <StateBlock
        icon={<SearchX size={28} aria-hidden="true" />}
        tone="neutral"
        title={t('detail.goneTitle')}
      >
        <p className={stateText}>{t('detail.gone')}</p>
        <Link to="/" className={stateButton}>
          {t('detail.backToBrowse')}
        </Link>
        <Link to="/my-tasks" className={stateOutline}>
          {t('detail.myTasks')}
        </Link>
      </StateBlock>
    );
  }
  if (tooMany) {
    return (
      <StateBlock
        icon={<Timer size={28} aria-hidden="true" />}
        tone="warn"
        title={t('detail.tooManyTitle')}
      >
        <p className={stateText}>
          <Trans
            i18nKey="detail.tooMany"
            components={{
              time: <span className="font-semibold tabular-nums">{formatCountdown(wait)}</span>,
            }}
          />
        </p>
        <button
          type="button"
          disabled={wait > 0}
          onClick={onRetry}
          className={cn(stateButton, 'disabled:opacity-50')}
        >
          {wait > 0
            ? t('detail.tryAgainIn', { time: formatCountdown(wait) })
            : t('common.tryAgain')}
        </button>
      </StateBlock>
    );
  }
  return (
    <StateBlock
      icon={<CircleAlert size={28} aria-hidden="true" />}
      tone="bad"
      title={t('detail.errorTitle')}
    >
      <p className={stateText}>{t('detail.error')}</p>
      <button type="button" onClick={onRetry} className={stateButton}>
        {t('common.tryAgain')}
      </button>
    </StateBlock>
  );
}

export default function TaskScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const position = usePosition();
  const task = useQuery({
    ...taskQuery(ulid, position),
    refetchInterval: (query) => taskPollInterval(query.state.data),
  });
  useTaskChannel(task.data);
  const [feeOpen, setFeeOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [reported, setReported] = useState(() => reportedAt('task', ulid));
  const navigate = useNavigate();
  const feeButton = useRef<HTMLButtonElement | null>(null);
  const moreButton = useRef<HTMLButtonElement | null>(null);
  const data = task.data;
  const me = useMe();

  return (
    <div>
      <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
        <SubBar
          title={t('detail.title')}
          actions={
            data &&
            !isParty(data) &&
            !isPosterTask(data) && (
              <button
                ref={moreButton}
                type="button"
                aria-label={t('detail.more')}
                onClick={() => setMenuOpen(true)}
                className="grid size-11 flex-none place-items-center rounded-full text-fg"
              >
                <Ellipsis size={22} aria-hidden="true" />
              </button>
            )
          }
        />
        {data && (
          <OfflineBanner
            lead={t('offline.lead')}
            message={t('detail.offline', { time: clock(task.dataUpdatedAt) })}
          />
        )}
        {data && isParty(data) ? (
          <WorkView task={data} onPhotoExpired={() => void task.refetch()} />
        ) : data ? (
          <>
            <div className="px-4 pt-1">
              <PublicBody task={data} onFeeInfo={() => setFeeOpen(true)} feeButton={feeButton} />
              {isPosterTask(data) ? (
                <div className="mb-1 rounded-card border border-line bg-card px-3 py-2.5">
                  <p className="m-0 text-[0.8125rem] font-bold text-muted">
                    {t('detail.exactTitle')}
                  </p>
                  {data.location.landmark && (
                    <p className="m-0 mt-1 text-[0.9375rem] font-semibold">
                      {data.location.landmark}
                    </p>
                  )}
                  <p className="m-0 mt-1 flex items-start gap-1.5 text-[0.8125rem]">
                    <Lock size={14} aria-hidden="true" className="mt-0.5 flex-none" />
                    {t('detail.onlyYou')}
                  </p>
                </div>
              ) : (
                <AreaNote task={data} />
              )}
              <PosterRow task={data} />
              <FeeSheet
                open={feeOpen}
                onOpenChange={setFeeOpen}
                offer={data.points}
                fee={data.fee}
                receive={data.worker_receives}
                returnFocusTo={feeButton}
              />
              {reported && <ReportedChip at={reported} />}
              <MoreMenu
                open={menuOpen}
                onOpenChange={setMenuOpen}
                returnFocusTo={moreButton}
                title={data.title}
                items={[
                  {
                    label: t('report.task'),
                    onSelect: () => {
                      setMenuOpen(false);
                      setReport({
                        type: 'task',
                        target: data.ulid,
                        title: t('report.task'),
                        notTold: t('report.posterWho'),
                      });
                    },
                  },
                ]}
              />
              <ReportSheet
                report={report}
                onOpenChange={(open) => !open && setReport(null)}
                returnFocusTo={moreButton}
                onSent={(sent) => {
                  setReported(sent.at);
                  void navigate('.', { replace: true, state: { toast: reportToast(t, sent) } });
                }}
              />
            </div>
            {me && <TaskBar task={data} me={me} />}
          </>
        ) : task.isPending ? (
          <Skeleton />
        ) : (
          <Refused error={task.error} onRetry={() => void task.refetch()} />
        )}
      </div>
    </div>
  );
}
