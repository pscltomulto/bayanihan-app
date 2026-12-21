import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, CheckCheck, CircleAlert, Inbox } from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiError } from '@/api/errors';
import { Alert } from '@/components/forms/FormAlert';
import {
  deadlineIn,
  formatCountdown,
  useCountdown,
  type Deadline,
} from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { kindOf, opens } from '@/notifications/kinds';
import {
  markRead,
  noticesQuery,
  unreadCountQuery,
  type NoticeFilter,
} from '@/notifications/queries';
import type { Notice } from '@/notifications/types';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { SignOutDialog } from '@/screens/me/SignOutDialog';
import { dayOffset, weekdayDate } from '@/tasks/format';
import { NoticeSheet } from './NoticeSheet';
import { useNoticeText } from './useNoticeText';

function cursorRefused(error: unknown) {
  return isApiError(error) && error.status === 422 && 'cursor' in error.errors;
}

function Row({
  notice,
  onOpen,
  onSheet,
}: {
  notice: Notice;
  onOpen: (notice: Notice) => void;
  onSheet: (notice: Notice) => void;
}) {
  const { t } = useTranslation();
  const text = useNoticeText()(notice);
  const unread = notice.read_at === null;
  const target = opens(notice);
  const Icon = kindOf(notice.kind).icon;
  const body = (
    <>
      <span
        className={cn(
          'mt-0.5 grid size-9 flex-none place-items-center rounded-full',
          unread ? 'bg-pri text-pri-fg' : 'bg-soft text-muted',
        )}
      >
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block wrap-anywhere', unread ? 'font-bold' : 'font-medium')}>
          {unread && <span className="sr-only">{t('notices.unreadLabel')} </span>}
          <span lang={text.headingLang}>{text.heading}</span>
        </span>
        {notice.body && (
          <span
            lang={text.bodyLang}
            className="mt-0.5 block text-[0.875rem] leading-snug wrap-anywhere text-muted"
          >
            {notice.body}
          </span>
        )}
      </span>
      <span className="flex flex-none flex-col items-end gap-1.5 text-[0.75rem] text-muted">
        {clock(notice.created_at)}
        {unread && <span aria-hidden="true" className="size-2 rounded-full bg-pri" />}
      </span>
    </>
  );
  const rowClass = cn(
    'flex w-full items-start gap-3 px-3 py-3 text-left text-fg',
    unread && 'bg-pri-soft/40',
  );
  return (
    <li>
      {target && 'to' in target ? (
        <Link to={target.to} className={rowClass} onClick={() => onOpen(notice)}>
          {body}
        </Link>
      ) : target ? (
        <button type="button" className={rowClass} onClick={() => onSheet(notice)}>
          {body}
        </button>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
    </li>
  );
}

type DayNames = { today: (date: string) => string; yesterday: (date: string) => string };

function dayLabel(iso: string, now: number, names: DayNames) {
  const offset = dayOffset(iso, now);
  const date = weekdayDate(iso);
  if (offset === 0) return names.today(date);
  if (offset === -1) return names.yesterday(date);
  return date;
}

function byDay(notices: Notice[], now: number, names: DayNames) {
  const groups: { label: string; items: Notice[] }[] = [];
  for (const item of notices) {
    const label = dayLabel(item.created_at, now, names);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

function Skeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="mx-4 lg:mx-6">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex gap-3 border-b border-line py-3">
          <span className="size-9 flex-none animate-pulse rounded-full bg-soft" />
          <span className="flex-1">
            <span className="block h-4 w-1/2 animate-pulse rounded bg-soft" />
            <span className="mt-2 block h-3 w-4/5 animate-pulse rounded bg-soft" />
          </span>
        </div>
      ))}
    </div>
  );
}

export default function NotificationsScreen() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const [filter, setFilter] = useState<NoticeFilter>('all');
  const list = useInfiniteQuery(noticesQuery(filter));
  const unread = useQuery(unreadCountQuery).data ?? 0;
  const [now] = useState(() => Date.now());
  const [sheet, setSheet] = useState<Notice | null>(null);
  const [everywhere, setEverywhere] = useState(false);
  const [reloaded, setReloaded] = useState(false);
  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);

  const markAll = useMutation({ networkMode: 'always', mutationFn: () => markRead(client, null) });

  const pageError = list.isFetchNextPageError ? list.error : null;
  const more = async () => {
    const result = await list.fetchNextPage();
    const error = result.isFetchNextPageError ? result.error : null;
    if (cursorRefused(error) && !reloaded) {
      setReloaded(true);
      await client.resetQueries({ queryKey: ['notifications', 'list', filter] });
    } else if (isApiError(error) && error.status === 429) {
      setRefusal(deadlineIn(error.retryAfter ?? 60));
    }
  };

  const open = (notice: Notice) => {
    if (notice.read_at === null && online)
      void markRead(client, [notice.id]).catch(() => undefined);
  };
  const openSheet = (notice: Notice) => {
    open(notice);
    setSheet(notice);
  };

  const notices = list.data?.pages.flatMap((page) => page.data) ?? [];
  const tabs = (
    <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 lg:mx-6">
      <ToggleGroup.Root
        type="single"
        value={filter}
        onValueChange={(next) => {
          if (next === 'all' || next === 'unread') setFilter(next);
        }}
        aria-label={t('notices.tabs')}
        className="inline-flex overflow-hidden rounded-full border border-line-strong bg-card"
      >
        {(['all', 'unread'] as const).map((value) => (
          <ToggleGroup.Item
            key={value}
            value={value}
            className="grid min-h-11 place-items-center px-4 text-[0.875rem] font-semibold text-muted data-[state=on]:bg-pri-soft data-[state=on]:text-pri-ink"
          >
            {value === 'all' ? t('notices.all') : t('notices.unread', { count: unread })}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup.Root>
      {unread > 0 && (
        <button
          type="button"
          disabled={!online || markAll.isPending}
          onClick={() => markAll.mutate()}
          className="inline-flex min-h-11 items-center gap-1.5 px-1 text-[0.875rem] font-bold text-pri-ink disabled:opacity-50"
        >
          <CheckCheck size={18} aria-hidden="true" />
          {t('notices.markAll')}
        </button>
      )}
    </div>
  );

  let content: ReactNode;
  if (list.isPending) {
    content = online ? (
      <Skeleton label={t('notices.loading')} />
    ) : (
      <OfflineBanner lead={t('offline.lead')} message={t('notices.needsConnection')} />
    );
  } else if (list.isError && notices.length === 0) {
    content = (
      <StateBlock
        icon={<CircleAlert size={28} aria-hidden="true" />}
        tone="bad"
        title={t('notices.errorTitle')}
      >
        <p className={stateText}>{t('notices.error')}</p>
        <button type="button" className={stateButton} onClick={() => void list.refetch()}>
          {t('common.tryAgain')}
        </button>
      </StateBlock>
    );
  } else if (notices.length === 0) {
    content =
      filter === 'unread' ? (
        <StateBlock
          icon={<CheckCheck size={28} aria-hidden="true" />}
          tone="ok"
          title={t('notices.caughtUpTitle')}
        >
          <p className={stateText}>{t('notices.caughtUp')}</p>
          <button type="button" className={stateButton} onClick={() => setFilter('all')}>
            {t('notices.showAll')}
          </button>
        </StateBlock>
      ) : (
        <StateBlock
          icon={<Inbox size={28} aria-hidden="true" />}
          tone="neutral"
          title={t('notices.emptyTitle')}
        >
          <p className={stateText}>{t('notices.empty')}</p>
          <Link to="/" className={stateButton}>
            {t('notices.browse')}
          </Link>
        </StateBlock>
      );
  } else {
    const failed =
      pageError &&
      !cursorRefused(pageError) &&
      !(isApiError(pageError) && pageError.status === 429);
    content = (
      <>
        {reloaded && (
          <Alert tone="warn" className="mx-4 mb-3 lg:mx-6">
            {t('notices.reloaded')}
          </Alert>
        )}
        {byDay(notices, now, {
          today: (date) => t('notices.today', { date }),
          yesterday: (date) => t('notices.yesterday', { date }),
        }).map((group, index) => (
          <section key={group.label} aria-labelledby={`notices-day-${index}`} className="mb-3">
            <h2
              id={`notices-day-${index}`}
              className="m-0 mx-4 mb-1 text-[0.8125rem] font-bold text-muted lg:mx-6"
            >
              {group.label}
            </h2>
            <ul className="m-0 list-none divide-y divide-line border-y border-line bg-card p-0 lg:mx-6 lg:rounded-card lg:border">
              {group.items.map((notice) => (
                <Row key={notice.id} notice={notice} onOpen={open} onSheet={openSheet} />
              ))}
            </ul>
          </section>
        ))}
        <div className="mx-4 mb-6 grid justify-items-center gap-2 lg:mx-6">
          {list.isFetchingNextPage ? (
            <p role="status" className="m-0 text-[0.875rem] text-muted">
              {t('notices.loadingMore')}
            </p>
          ) : failed ? (
            <>
              <p className="m-0 text-[0.875rem] text-muted">{t('notices.moreFailed')}</p>
              <button type="button" className={stateButton} onClick={() => void more()}>
                {t('common.tryAgain')}
              </button>
            </>
          ) : list.hasNextPage ? (
            <>
              {wait > 0 && (
                <p className="m-0 text-[0.875rem] text-muted">
                  <Trans
                    i18nKey="notices.tooMany"
                    components={{
                      time: <span className="tabular-nums">{formatCountdown(wait)}</span>,
                    }}
                  />
                </p>
              )}
              <button
                type="button"
                disabled={wait > 0 || !online}
                className={cn(stateButton, 'disabled:opacity-50')}
                onClick={() => void more()}
              >
                {t('notices.loadMore')}
                {wait > 0 && (
                  <span aria-hidden="true" className="tabular-nums">
                    &nbsp;· {formatCountdown(wait)}
                  </span>
                )}
              </button>
            </>
          ) : (
            <p className="m-0 flex items-center gap-1.5 text-[0.875rem] text-muted">
              <BellOff size={16} aria-hidden="true" />
              {t('notices.end')}
            </p>
          )}
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-auto lg:max-w-[720px] lg:px-2">
      <SubBar title={t('meHub.notifications')} />
      {notices.length > 0 && (
        <OfflineBanner
          lead={t('offline.lead')}
          message={t('notices.offline', { time: clock(list.dataUpdatedAt) })}
        />
      )}
      {tabs}
      {markAll.isError && <Alert className="mx-4 mb-3 lg:mx-6">{t('notices.markFailed')}</Alert>}
      {content}
      <NoticeSheet
        notice={sheet}
        onClose={() => setSheet(null)}
        onSignOutEverywhere={() => {
          setSheet(null);
          setEverywhere(true);
        }}
      />
      <SignOutDialog everywhere open={everywhere} onOpenChange={setEverywhere} client={client} />
    </div>
  );
}
