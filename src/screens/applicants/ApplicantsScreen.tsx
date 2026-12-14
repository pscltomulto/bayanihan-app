import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DropdownMenu } from 'radix-ui';
import {
  CircleAlert,
  Clock,
  Ellipsis,
  MapPin,
  SearchX,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from 'lucide-react';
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
import { Refused } from '@/screens/task/TaskScreen';
import {
  applicantsQuery,
  filtersFrom,
  type ApplicantFilters,
  type ApplicantList,
} from '@/tasks/applications';
import { taskQuery } from '@/tasks/detail';
import { deadlineLong, initials, points } from '@/tasks/format';
import { badge, Money, TrustChips } from '@/tasks/TaskCard';
import { isPosterTask, type Applicant, type PosterTask } from '@/tasks/types';
import { SortSheet } from './SortSheet';

export const pollEveryMs = 15_000;
const pickWindowMs = 6 * 3_600_000;

export function Avatar({
  name,
  photo,
  size = 44,
}: {
  name: string;
  photo: string | null;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="grid flex-none place-items-center overflow-hidden rounded-full bg-pri-soft text-[0.875rem] font-bold text-pri-ink"
    >
      {photo ? <img src={photo} alt="" className="size-full object-cover" /> : initials(name)}
    </span>
  );
}

export function useDecisionWait(
  copy: 'applicants.tooMany' | 'work.tooMany' = 'applicants.tooMany',
) {
  const [refused, setRefused] = useState<ApiError | null>(null);
  const until = useMemo(() => (refused ? deadlineIn(refused.retryAfter ?? 60) : null), [refused]);
  const wait = useCountdown(until);
  const notice = (
    <RetryNotice seconds={wait} deadline={until} className="mt-3">
      {(left) => <Trans i18nKey={copy} components={{ time: <>{left}</> }} />}
    </RetryNotice>
  );
  return { wait, notice, refuse: setRefused };
}

function Card({
  applicant,
  taskUlid,
  category,
  onStar,
  starring,
  full,
}: {
  applicant: Applicant;
  taskUlid: string;
  category: string;
  onStar: () => void;
  starring: boolean;
  full: boolean;
}) {
  const { t } = useTranslation();
  const name = applicant.worker?.display_name ?? '';
  const asked = applicant.poster_questions + applicant.worker_questions;
  const inactive = applicant.status !== 'pending';
  return (
    <li>
      <article
        className={cn('rounded-card border border-line bg-card p-3', inactive && 'opacity-70')}
      >
        <div className="flex items-start gap-3">
          <Avatar name={name} photo={applicant.worker?.photo_url ?? null} />
          <div className="min-w-0 flex-1">
            <h3 className="m-0 text-base font-semibold">{name}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted">
              {applicant.worker && <TrustChips user={applicant.worker} />}
              {applicant.worker && (
                <span>{t('applicants.tasksDone', { count: applicant.worker.tasks_done })}</span>
              )}
              {inactive && (
                <span className={cn(badge, 'bg-soft text-muted')}>
                  {applicant.status === 'withdrawn'
                    ? t('applicant.withdrawn')
                    : t('applicant.notPicked')}
                </span>
              )}
            </div>
          </div>
          {!inactive && (
            <button
              type="button"
              aria-label={t('applicants.star', { name })}
              aria-pressed={applicant.shortlisted}
              aria-busy={starring || undefined}
              disabled={starring || (full && !applicant.shortlisted)}
              onClick={onStar}
              className="-m-2 grid size-11 flex-none place-items-center rounded-full text-muted aria-pressed:text-[#D97706] disabled:opacity-50"
            >
              <Star
                size={22}
                aria-hidden="true"
                className={cn(applicant.shortlisted && 'fill-[#D97706]')}
              />
            </button>
          )}
        </div>
        <p className="m-0 mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.8125rem] text-muted">
          <span>{t('applicants.inCategory', { count: applicant.category_done, category })}</span>
          {applicant.distance_band && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} aria-hidden="true" />
              {t(`applicants.band.${applicant.distance_band}`)}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Clock size={14} aria-hidden="true" />
            {sentAt(applicant.earliest_start_at)}
          </span>
        </p>
        {applicant.note && (
          <p className="m-0 mt-2 line-clamp-3 text-[0.9375rem] break-words">“{applicant.note}”</p>
        )}
        <div className="mt-2 flex items-center justify-between gap-2 text-[0.8125rem] text-muted">
          <span>{t('applicants.questions', { count: asked })}</span>
          <Link
            to={`/applications/${applicant.ulid}?task=${taskUlid}`}
            aria-label={t('applicants.viewLabel', { name })}
            className="inline-flex min-h-11 items-center px-2 font-bold text-pri-ink"
          >
            {t('applicants.view')}
          </Link>
        </div>
      </article>
    </li>
  );
}

function Header({ task, count }: { task: PosterTask; count: number }) {
  const { t } = useTranslation();
  const [now] = useState(() => Date.now());
  const pickBy = Date.parse(task.deadline_at) - pickWindowMs;
  const urgent = pickBy - now <= pickWindowMs;
  return (
    <section className="rounded-card border border-line bg-card p-3">
      <h2 className="m-0 text-base leading-[1.3] font-semibold">
        <Link to={`/tasks/${task.ulid}`} className="text-fg">
          {task.title}
        </Link>
      </h2>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <Money value={task.points} className="text-[0.9375rem]" />
        <span className="text-[0.8125rem] text-muted">
          {t('applicants.held')} · {deadlineLong(task.deadline_at)}
        </span>
      </div>
      <p className="m-0 mt-2 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted">
        <span className={cn(badge, 'bg-soft text-fg')}>{t('applicants.open')}</span>
        <span>{t('applicants.applied', { count })}</span>
        {task.applications_closed_reason === 'full' && (
          <span className={cn(badge, 'bg-warn-soft text-warn-ink')}>
            {t('applicants.full', { count: task.applicant_count, max: 15 })}
          </span>
        )}
        {task.applications_closed_reason === 'poster_closed' && (
          <span className={cn(badge, 'bg-soft text-fg')}>{t('applicants.closedByYou')}</span>
        )}
        <span className={cn(badge, urgent ? 'bg-warn-soft text-warn-ink' : 'bg-soft text-fg')}>
          <Clock size={13} aria-hidden="true" />
          {urgent
            ? t('mine.pickByLeft', {
                when: deadlineLong(new Date(pickBy).toISOString(), now),
                left: `${Math.max(1, Math.ceil((pickBy - now) / 3_600_000))} h`,
              })
            : t('mine.pickBy', { when: deadlineLong(new Date(pickBy).toISOString(), now) })}
        </span>
      </p>
      {task.reopen_count > 0 && (
        <p className="m-0 mt-2 rounded-control bg-warn-soft px-3 py-2 text-[0.875rem] text-warn-ink">
          {t('applicants.reopened')}
        </p>
      )}
    </section>
  );
}

function List({ task }: { task: PosterTask }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const [search, setSearch] = useSearchParams();
  const filters = filtersFrom(search);
  const starredOnly = search.get('starred') === '1';
  const list = useQuery({ ...applicantsQuery(task.ulid, filters), refetchInterval: pollEveryMs });
  const [sheet, setSheet] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [dialog, setDialog] = useState<'close' | 'cancel' | 'notHere' | null>(null);
  const [starNote, setStarNote] = useState<string | null>(null);
  const decisions = useDecisionWait();

  const setFilters = (next: Partial<ApplicantFilters> & { starred?: boolean }) =>
    setSearch(
      (current) => {
        const merged = new URLSearchParams(current);
        const all = { ...filtersFrom(current), ...next };
        merged.set('sort', all.sort);
        for (const [key, on, value] of [
          ['verified', all.verified, '1'],
          ['rating', all.fourUp, '4'],
          ['status', all.all, 'all'],
          ['starred', next.starred ?? current.get('starred') === '1', '1'],
        ] as const) {
          if (on) merged.set(key, value);
          else merged.delete(key);
        }
        if (merged.get('sort') === 'best_match') merged.delete('sort');
        return merged;
      },
      { replace: true },
    );

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['applicants', task.ulid] });
    void client.invalidateQueries({ queryKey: ['task', task.ulid] });
    void client.invalidateQueries({ queryKey: ['my-tasks'] });
  };

  const star = useMutation({
    mutationFn: (applicant: Applicant) =>
      api<{ data: { ulid: string; shortlisted: boolean; shortlist_count: number } }>(
        `/applications/${encodeURIComponent(applicant.ulid)}/shortlist`,
        { method: 'POST', body: { shortlisted: !applicant.shortlisted } },
      ),
    onSuccess: (answer, applicant) => {
      client.setQueriesData<ApplicantList>({ queryKey: ['applicants', task.ulid] }, (current) =>
        current
          ? {
              data: current.data.map((row) =>
                row.ulid === answer.data.ulid
                  ? { ...row, shortlisted: answer.data.shortlisted }
                  : row,
              ),
              meta: { ...current.meta, shortlist_count: answer.data.shortlist_count },
            }
          : current,
      );
      setStarNote(
        answer.data.shortlisted
          ? t('applicants.starredNote', { name: applicant.worker?.display_name ?? '' })
          : null,
      );
    },
    onError: (error) => {
      if (isApiError(error, 'TOO_MANY_REQUESTS')) return decisions.refuse(error);
      if (isApiError(error, 'LIMIT_REACHED')) {
        setStarNote(t('applicants.starLimit', { max: list.data?.meta.max_shortlist ?? 5 }));
      }
      refresh();
    },
  });

  const closeApplications = useMutation({
    mutationFn: () =>
      api(`/tasks/${encodeURIComponent(task.ulid)}/applications/close`, { method: 'POST' }),
    onSuccess: () => {
      setDialog(null);
      refresh();
      const toast: ToastState = { toast: t('applicants.closed') };
      void navigate('.', { replace: true, state: toast });
    },
    onError: (error) => {
      if (isApiError(error, 'TOO_MANY_REQUESTS')) return decisions.refuse(error);
      if (isApiError(error, 'INVALID_TRANSITION')) setDialog('notHere');
      refresh();
    },
  });

  const cancelTask = useMutation({
    mutationFn: () => api(`/tasks/${encodeURIComponent(task.ulid)}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      setDialog(null);
      refresh();
      void client.invalidateQueries({ queryKey: ['wallet'] });
      const toast: ToastState = {
        toast: t('applicants.cancelled', { points: points(task.points) }),
      };
      void navigate('/my-tasks?show=cancelled', { state: toast });
    },
    onError: (error) => {
      if (isApiError(error, 'TOO_MANY_REQUESTS')) return decisions.refuse(error);
      if (isApiError(error)) setDialog('notHere');
      refresh();
    },
  });

  const data = list.data;
  const rows = (data?.data ?? []).filter((row) => !starredOnly || row.shortlisted);
  const active = [
    filters.verified && { key: 'verified', label: t('applicants.verifiedChip') },
    filters.fourUp && { key: 'fourUp', label: t('applicants.fourChip') },
  ].filter(Boolean) as { key: 'verified' | 'fourUp'; label: string }[];
  const full = !!data && data.meta.shortlist_count >= data.meta.max_shortlist;
  const sortLabel = t(`applicants.sort.${filters.sort}`);

  return (
    <>
      <SubBar
        title={t('applicants.title')}
        fallback="/my-tasks"
        actions={
          <Menu
            disabled={!online}
            canClose={task.applications_open}
            all={filters.all}
            onClose={() => setDialog('close')}
            onToggleAll={() => setFilters({ all: !filters.all })}
            onCancel={() => setDialog('cancel')}
          />
        }
      />
      <div className="px-4 pb-6 lg:px-6">
        <OfflineBanner
          lead={t('offline.lead')}
          className="mx-0"
          message={
            list.dataUpdatedAt
              ? t('applicants.offline', { time: clock(list.dataUpdatedAt) })
              : undefined
          }
        />
        <Header task={task} count={task.applicant_count} />

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            ref={opener}
            type="button"
            aria-label={t('applicants.sortLabel', { sort: sortLabel })}
            onClick={() => setSheet(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 text-[0.875rem] font-semibold"
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            {sortLabel}
          </button>
          {data && (
            <button
              type="button"
              aria-pressed={starredOnly}
              onClick={() => setFilters({ starred: !starredOnly })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 text-[0.875rem] font-semibold aria-pressed:border-pri aria-pressed:bg-pri-soft aria-pressed:text-pri-ink"
            >
              <Star size={16} aria-hidden="true" />
              {t('applicants.starred', {
                count: data.meta.shortlist_count,
                max: data.meta.max_shortlist,
              })}
            </button>
          )}
          {active.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-label={t('applicants.remove', { filter: chip.label })}
              onClick={() => setFilters({ [chip.key]: false })}
              className="inline-flex min-h-11 items-center gap-1 rounded-full bg-pri-soft px-3 text-[0.875rem] font-semibold text-pri-ink"
            >
              {chip.label}
              <X size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
        <p role="status" className="m-0 mt-2 min-h-5 text-[0.8125rem] text-muted">
          {starNote}
        </p>
        {decisions.notice}

        {!data ? (
          list.isError ? (
            isApiError(list.error, 'TOO_MANY_REQUESTS') ? (
              <Refused error={list.error} onRetry={() => void list.refetch()} />
            ) : (
              <StateBlock
                tone="bad"
                icon={<CircleAlert size={28} aria-hidden="true" />}
                title={t('applicants.errorTitle')}
              >
                <p className={stateText}>{t('applicants.error')}</p>
                <button type="button" className={stateButton} onClick={() => void list.refetch()}>
                  {t('common.tryAgain')}
                </button>
              </StateBlock>
            )
          ) : (
            <p role="status" className="m-0 py-6 text-center text-muted">
              {t('applicants.loading')}
            </p>
          )
        ) : rows.length === 0 && active.length === 0 && !starredOnly ? (
          <StateBlock
            tone="pri"
            icon={<Users size={28} aria-hidden="true" />}
            title={t('applicants.emptyTitle')}
          >
            <p className={stateText}>{t('applicants.empty')}</p>
          </StateBlock>
        ) : rows.length === 0 ? (
          <StateBlock
            tone="neutral"
            icon={<SearchX size={28} aria-hidden="true" />}
            title={starredOnly ? t('applicants.noStarred') : t('applicants.noMatchTitle')}
          >
            {!starredOnly && (
              <p className={stateText}>
                {t('applicants.noMatch', { count: task.applicant_count })}
              </p>
            )}
            <button
              type="button"
              className={stateOutline}
              onClick={() => setFilters({ verified: false, fourUp: false, starred: false })}
            >
              {t('applicants.clear')}
            </button>
          </StateBlock>
        ) : (
          <ul aria-label={t('applicants.list')} className="m-0 mt-1 grid list-none gap-3 p-0">
            {rows.map((row) => (
              <Card
                key={row.ulid}
                applicant={row}
                taskUlid={task.ulid}
                category={task.category.label}
                full={full}
                starring={star.isPending && star.variables?.ulid === row.ulid}
                onStar={() => online && decisions.wait === 0 && star.mutate(row)}
              />
            ))}
          </ul>
        )}

        <SortSheet
          open={sheet}
          onOpenChange={setSheet}
          filters={filters}
          category={task.category.label}
          returnFocusTo={opener}
          onApply={(next) => {
            setFilters(next);
            setSheet(false);
          }}
        />

        <ConfirmDialog
          open={dialog === 'close'}
          onOpenChange={(open) => !open && setDialog(null)}
          title={t('applicants.closeTitle')}
          confirm={t('applicants.closeConfirm')}
          cancel={t('applicants.keepOpen')}
          busy={closeApplications.isPending}
          disabled={!online || decisions.wait > 0}
          error={decisions.notice}
          onConfirm={() => closeApplications.mutate()}
        >
          <p className="m-0">{t('applicants.closeBody', { count: task.applicant_count })}</p>
        </ConfirmDialog>
        <ConfirmDialog
          open={dialog === 'cancel'}
          onOpenChange={(open) => !open && setDialog(null)}
          title={t('applicants.cancelTitle')}
          confirm={t('applicants.cancelConfirm')}
          cancel={t('applicants.keepTask')}
          busy={cancelTask.isPending}
          disabled={!online || decisions.wait > 0}
          error={decisions.notice}
          onConfirm={() => cancelTask.mutate()}
        >
          <p className="m-0">{t('applicants.cancelBody', { points: points(task.points) })}</p>
          {task.applicant_count > 0 && (
            <p className="m-0 mt-2 font-semibold">{t('applicants.cancelStanding')}</p>
          )}
        </ConfirmDialog>
        <ConfirmDialog
          open={dialog === 'notHere'}
          onOpenChange={(open) => !open && setDialog(null)}
          title={t('applicants.notHereTitle')}
          confirm={t('applicants.openTask')}
          cancel={t('applicant.notYet')}
          tone="pri"
          onConfirm={() => void navigate(`/tasks/${task.ulid}`)}
        >
          <p className="m-0">{t('applicants.notHere')}</p>
        </ConfirmDialog>
      </div>
    </>
  );
}

function Menu({
  disabled,
  canClose,
  all,
  onClose,
  onToggleAll,
  onCancel,
}: {
  disabled: boolean;
  canClose: boolean;
  all: boolean;
  onClose: () => void;
  onToggleAll: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const item =
    'flex min-h-11 cursor-pointer items-center rounded-control px-3 text-[0.9375rem] outline-none data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[highlighted]:bg-soft';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={t('applicants.more')}
        className="grid size-11 place-items-center rounded-full text-fg"
      >
        <Ellipsis size={22} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-56 rounded-card border border-line bg-card p-1 text-fg shadow-soft"
        >
          {canClose && (
            <DropdownMenu.Item disabled={disabled} onSelect={onClose} className={item}>
              {t('applicants.close')}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item onSelect={onToggleAll} className={item}>
            {all ? t('applicants.showActive') : t('applicants.showAll')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            disabled={disabled}
            onSelect={onCancel}
            className={cn(item, 'text-bad-ink')}
          >
            {t('applicants.cancel')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export default function ApplicantsScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const task = useQuery(taskQuery(ulid, null));
  const data = task.data;

  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
      {!(data && isPosterTask(data) && data.status === 'open') && (
        <SubBar title={t('applicants.title')} fallback="/my-tasks" />
      )}
      {data && isPosterTask(data) && data.status === 'open' ? (
        <List task={data} />
      ) : data ? (
        <StateBlock
          tone="neutral"
          icon={<SearchX size={28} aria-hidden="true" />}
          title={t('applicants.notHereTitle')}
        >
          <Link to={`/tasks/${ulid}`} className={stateButton}>
            {t('applicants.openTask')}
          </Link>
        </StateBlock>
      ) : task.isError ? (
        isApiError(task.error, 'NOT_FOUND') || isApiError(task.error, 'FORBIDDEN') ? (
          <StateBlock
            tone="neutral"
            icon={<SearchX size={28} aria-hidden="true" />}
            title={t('applicants.goneTitle')}
          >
            <p className={stateText}>{t('applicants.gone')}</p>
            <Link to="/my-tasks" className={stateButton}>
              {t('applicants.backToMyTasks')}
            </Link>
          </StateBlock>
        ) : (
          <Refused error={task.error} onRetry={() => void task.refetch()} />
        )
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('applicants.loading')}
        </p>
      )}
    </div>
  );
}
