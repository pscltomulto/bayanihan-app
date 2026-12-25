import { useMemo, useState, type ReactNode } from 'react';
import { ToggleGroup } from 'radix-ui';
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  ClipboardList,
  Clock,
  Hourglass,
  LogOut,
  Play,
  Send,
  ShieldAlert,
  Undo2,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { canObserve, useInView } from '@/screens/browse/useInView';
import { deadlineShort } from '@/tasks/format';
import {
  appliedFilters,
  listsFor,
  postedFilters,
  useMineList,
  type AppliedFilter,
  type MineList,
  type MineRow,
  type PostedFilter,
} from '@/tasks/mine';
import { badge, CategoryThumb, Money, TaskCardSkeleton } from '@/tasks/TaskCard';
import type { ApplicationStatus, MyApplication, MyTaskCard, TaskStatus } from '@/tasks/types';

// Decision 0006 #12: the pick-by reminder starts 6 h before the deadline.
const pickWindowMs = 6 * 3_600_000;

const taskIcons: Record<TaskStatus, typeof Clock> = {
  open: ClipboardList,
  assigned: UserCheck,
  in_progress: Play,
  proof_submitted: Send,
  disputed: ShieldAlert,
  completed: CircleCheck,
  cancelled: CircleX,
};
const taskTones: Record<TaskStatus, string> = {
  open: 'bg-soft text-fg',
  assigned: 'bg-pri-soft text-pri-ink',
  in_progress: 'bg-pri-soft text-pri-ink',
  proof_submitted: 'bg-warn-soft text-warn-ink',
  disputed: 'bg-bad-soft text-bad-ink',
  completed: 'bg-ok-soft text-ok-ink',
  cancelled: 'bg-soft text-muted',
};
const applicationIcons: Partial<Record<ApplicationStatus, typeof Clock>> = {
  pending: Hourglass,
  not_selected: CircleDashed,
  withdrawn: Undo2,
  expired: CircleX,
  released: LogOut,
};

function Row({
  to,
  title,
  points,
  children,
  tile,
}: {
  to: string | null;
  title: string;
  points: number;
  children: ReactNode;
  tile: ReactNode;
}) {
  return (
    <li>
      <article className="relative grid grid-cols-[56px_minmax(0,1fr)] gap-3 rounded-card border border-line bg-card p-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus has-[a:focus:not(:focus-visible)]:outline-none">
        {tile}
        <div className="min-w-0">
          <h2 className="m-0 line-clamp-2 text-base leading-[1.3] font-semibold">
            {to ? (
              <Link
                to={to}
                className="text-fg no-underline outline-none after:absolute after:inset-0 after:rounded-card after:content-['']"
              >
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
          <Money value={points} className="mt-1 text-[0.9375rem]" />
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted">
            {children}
          </div>
        </div>
      </article>
    </li>
  );
}

function PickBy({ deadline, now }: { deadline: string; now: number }) {
  const { t } = useTranslation();
  const pickBy = Date.parse(deadline) - pickWindowMs;
  const when = deadlineShort(new Date(pickBy).toISOString(), now);
  const urgent = pickBy - now <= pickWindowMs;
  return (
    <span className={cn(badge, urgent ? 'bg-warn-soft text-warn-ink' : 'bg-soft text-fg')}>
      <Clock size={13} aria-hidden="true" />
      {urgent
        ? t('mine.pickByLeft', {
            when,
            left: `${Math.max(1, Math.ceil((pickBy - now) / 3_600_000))} h`,
          })
        : t('mine.pickBy', { when })}
    </span>
  );
}

function TaskRow({
  task,
  role,
  now,
}: {
  task: MyTaskCard;
  role: 'poster' | 'worker';
  now: number;
}) {
  const { t } = useTranslation();
  const Icon = taskIcons[task.status];
  const checking = task.moderation === 'held';
  const going = task.status !== 'completed' && task.status !== 'cancelled';
  return (
    <Row
      to={`/tasks/${task.ulid}`}
      title={task.title}
      points={task.points}
      tile={<CategoryThumb icon={task.category.icon} photo={task.cover_photo_url} />}
    >
      <span className={cn(badge, checking ? 'bg-warn-soft text-warn-ink' : taskTones[task.status])}>
        <Icon size={13} aria-hidden="true" />
        {checking ? t('mine.checking') : t(`mine.status.${task.status}`)}
      </span>
      {role === 'worker' && going && <span>{t('mine.pickedForYou')}</span>}
      {role === 'poster' && task.status === 'open' && !checking && (
        <>
          <span className="font-medium text-fg">
            {task.applicant_count > 0
              ? t('mine.waiting', { count: task.applicant_count })
              : t('mine.noApplicants')}
          </span>
          <PickBy deadline={task.deadline_at} now={now} />
        </>
      )}
    </Row>
  );
}

function ApplicationRow({ application, now }: { application: MyApplication; now: number }) {
  const { t } = useTranslation();
  const Icon = applicationIcons[application.status] ?? Hourglass;
  const waiting = application.status === 'pending';
  const unanswered = Math.max(0, application.poster_questions - application.worker_questions);
  const closedNotes: Partial<Record<ApplicationStatus, string>> = {
    not_selected: t('mine.notPicked'),
    withdrawn: t('mine.withdrew'),
    released: t('mine.droppedOut'),
    expired: t('mine.taskClosed'),
  };
  const note =
    closedNotes[application.status] ??
    (unanswered > 0
      ? t('mine.questions', { count: unanswered })
      : t('mine.appliedWhen', {
          when: deadlineShort(application.created_at, now).replace(/,.*$/, '').toLowerCase(),
        }));
  return (
    // Closed applications have nothing left to do, so they don't open (L9).
    <Row
      to={waiting ? `/applications/${application.ulid}` : null}
      title={application.task.title}
      points={application.task.points}
      tile={
        <span
          aria-hidden="true"
          className="grid size-[56px] flex-none place-items-center rounded-control bg-soft text-pri-ink"
        >
          <Icon size={26} aria-hidden="true" />
        </span>
      }
    >
      <span className={cn(badge, waiting ? 'bg-pri-soft text-pri-ink' : 'bg-soft text-muted')}>
        <Icon size={13} aria-hidden="true" />
        {t(`mine.application.${application.status as 'pending'}`)}
      </span>
      <span className={cn(unanswered > 0 && waiting && 'font-medium text-fg')}>{note}</span>
    </Row>
  );
}

function rowKey(row: MineRow) {
  return row.kind === 'task' ? `${row.role}-${row.task.ulid}` : `a-${row.application.ulid}`;
}

function useLists(lists: MineList[]) {
  // Hooks can't run in a loop of changing length; a tab has at most three lists, and a repeated
  // list shares its query, so the unused slots cost nothing.
  const first = useMineList(lists[0]!);
  const second = useMineList(lists[1] ?? lists[0]!);
  const third = useMineList(lists[2] ?? lists[0]!);
  return [first, second, third].slice(0, lists.length);
}

function Lists({ lists, empty, label }: { lists: MineList[]; empty: ReactNode; label: string }) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const queries = useLists(lists);
  const [now] = useState(() => Date.now());

  // A list shows once the one above it has no more pages, so rows keep the API's order.
  const current = queries.findIndex((query) => query.hasNextPage !== false);
  const shown = current === -1 ? queries : queries.slice(0, current + 1);
  const rows = shown.flatMap((query) => query.data?.pages.flatMap((page) => page.data) ?? []);
  const more = current === -1 ? undefined : queries[current];
  const loading = shown.some((query) => query.isPending && query.fetchStatus === 'fetching');
  const failed = queries.find((query) => query.isError && !query.data);
  const refused = [failed, more?.isFetchNextPageError ? more : undefined].find((query) =>
    isApiError(query?.error, 'TOO_MANY_REQUESTS'),
  );
  const refusal = useMemo(() => {
    const error = refused?.error;
    return isApiError(error) ? deadlineIn(error.retryAfter ?? 60, refused?.errorUpdatedAt) : null;
  }, [refused?.error, refused?.errorUpdatedAt]);
  const wait = useCountdown(refusal);
  const updated = Math.min(...shown.map((query) => query.dataUpdatedAt || Infinity));

  const loadMore = () => {
    if (more?.data && !more.isFetchingNextPage && !more.isFetchNextPageError) {
      void more.fetchNextPage();
    }
  };
  const sentinel = useInView<HTMLDivElement>(loadMore, {
    enabled: !!more?.data && online,
    watch: rows.length,
  });
  const retry = () => queries.forEach((query) => void query.refetch());
  const tooMany = (
    <RetryNotice seconds={wait} deadline={refusal} className="mt-3">
      {(time) => <Trans i18nKey="mine.tooMany" components={{ time: <>{time}</> }} />}
    </RetryNotice>
  );

  if (loading) {
    return (
      <div role="status" aria-label={t('mine.loading')} className="grid gap-3">
        <TaskCardSkeleton />
        <TaskCardSkeleton />
        <TaskCardSkeleton />
      </div>
    );
  }
  if (failed && rows.length === 0) {
    if (!online) {
      return (
        <StateBlock
          tone="neutral"
          icon={<WifiOff size={28} aria-hidden="true" />}
          title={t('mine.offlineTitle')}
        >
          <p className={stateText}>{t('mine.offlineCold')}</p>
        </StateBlock>
      );
    }
    return (
      <>
        <StateBlock
          tone="bad"
          icon={<CircleAlert size={28} aria-hidden="true" />}
          title={t('mine.errorTitle')}
        >
          <p className={stateText}>{t('mine.error')}</p>
          <button type="button" className={stateButton} onClick={retry} disabled={wait > 0}>
            {t('common.tryAgain')}
          </button>
        </StateBlock>
        {tooMany}
      </>
    );
  }

  const banner = (
    <OfflineBanner
      lead={t('offline.lead')}
      className="mx-0"
      message={Number.isFinite(updated) ? t('mine.offline', { time: clock(updated) }) : undefined}
    />
  );
  if (rows.length === 0 && !more) {
    return (
      <>
        {banner}
        {empty}
      </>
    );
  }
  return (
    <>
      {banner}
      <ul aria-label={label} className="m-0 grid list-none gap-3 p-0">
        {rows.map((row) =>
          row.kind === 'task' ? (
            <TaskRow key={rowKey(row)} task={row.task} role={row.role} now={now} />
          ) : (
            <ApplicationRow key={rowKey(row)} application={row.application} now={now} />
          ),
        )}
      </ul>
      {more?.isFetchingNextPage && (
        <p role="status" className="mt-3 mb-0 text-center text-[0.875rem] text-muted">
          {t('mine.loadingMore')}
        </p>
      )}
      {tooMany}
      {more?.data &&
        online &&
        !more.isFetchingNextPage &&
        (!canObserve() || more.isFetchNextPageError) && (
          <button
            type="button"
            onClick={() => void more.fetchNextPage()}
            disabled={wait > 0}
            className="mt-3 min-h-11 w-full rounded-control border border-line-strong bg-card font-bold text-pri-ink disabled:opacity-60"
          >
            {more.isFetchNextPageError ? t('common.tryAgain') : t('mine.more')}
          </button>
        )}
      <div ref={sentinel} aria-hidden="true" className="h-px" />
    </>
  );
}

const filterButton =
  'min-h-11 flex-auto rounded-full px-1.5 text-[0.875rem] font-semibold text-muted data-[state=on]:bg-card data-[state=on]:text-fg data-[state=on]:shadow-sm';

export default function MyTasksScreen() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'applied' ? 'applied' : 'posted';
  const show = params.get('show') ?? '';
  const posted: PostedFilter = (postedFilters as readonly string[]).includes(show)
    ? (show as PostedFilter)
    : 'open';
  const applied: AppliedFilter = (appliedFilters as readonly string[]).includes(show)
    ? (show as AppliedFilter)
    : 'active';
  const filter = tab === 'posted' ? posted : applied;
  const lists = tab === 'posted' ? listsFor('posted', posted) : listsFor('applied', applied);
  const go = (next: { tab?: string; show?: string }) =>
    setParams(
      (current) => {
        const merged = new URLSearchParams(current);
        if (next.tab) {
          merged.set('tab', next.tab);
          merged.delete('show');
        }
        if (next.show) merged.set('show', next.show);
        return merged;
      },
      { replace: true },
    );

  const empty =
    tab === 'posted' ? (
      <StateBlock
        tone="pri"
        icon={<ClipboardList size={28} aria-hidden="true" />}
        title={t(`mine.emptyPosted.${posted}`)}
      >
        <p className={stateText}>{t('mine.emptyPostedText')}</p>
        <Link to="/post" className={stateButton}>
          {t('mine.post')}
        </Link>
      </StateBlock>
    ) : (
      <StateBlock
        tone="pri"
        icon={<ClipboardList size={28} aria-hidden="true" />}
        title={applied === 'active' ? t('mine.emptyApplied') : t('mine.emptyAppliedClosed')}
      >
        <p className={stateText}>{t('mine.emptyAppliedText')}</p>
        <Link to="/" className={stateButton}>
          {t('mine.browse')}
        </Link>
      </StateBlock>
    );

  return (
    <div className="mx-auto w-full max-w-[600px] px-4 pb-6 lg:mx-0 lg:px-6">
      <ToggleGroup.Root
        type="single"
        value={tab}
        onValueChange={(value) => value && go({ tab: value })}
        aria-label={t('mine.tabs')}
        className="mb-3 grid grid-cols-2 border-b border-line"
      >
        {(['posted', 'applied'] as const).map((value) => (
          <ToggleGroup.Item
            key={value}
            value={value}
            className="-mb-px min-h-12 border-b-2 border-transparent text-[0.9375rem] font-bold text-muted data-[state=on]:border-pri data-[state=on]:text-pri-ink"
          >
            {t(`mine.${value}`)}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup.Root>
      <ToggleGroup.Root
        type="single"
        value={filter}
        onValueChange={(value) => value && go({ show: value })}
        aria-label={t('mine.filters')}
        className="mb-4 flex flex-wrap gap-1 rounded-[26px] bg-soft p-1"
      >
        {(tab === 'posted' ? postedFilters : appliedFilters).map((value) => (
          <ToggleGroup.Item key={value} value={value} className={filterButton}>
            {t(`mine.${value}`)}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup.Root>
      <Lists key={`${tab}-${filter}`} lists={lists} empty={empty} label={t(`mine.${tab}`)} />
    </div>
  );
}
