import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, ListFilter, Wallet as WalletIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiError } from '@/api/errors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { filtered, historyQuery, type Filter } from '@/wallet/queries';
import { HistoryItem, WalletSkeleton, weekdayDay } from './parts';

const filters: Filter[] = ['all', 'tasks', 'added', 'cashOuts'];

function Wait({ seconds }: { seconds: number }) {
  const refusal = useMemo(() => deadlineIn(seconds), [seconds]);
  const left = useCountdown(refusal);
  return (
    <p role="status" className="m-0 py-3 text-center text-[0.875rem] text-warn-ink">
      <Trans
        i18nKey="history.tooMany"
        components={{
          time: <span className="font-semibold tabular-nums">{formatCountdown(left)}</span>,
        }}
      />
    </p>
  );
}

function Empty({
  filter,
  more,
  count,
  onMore,
}: {
  filter: Filter;
  more: boolean;
  count: number;
  onMore: () => void;
}) {
  const { t } = useTranslation();
  const icon = <WalletIcon size={28} aria-hidden="true" />;
  if (filter === 'all') {
    return (
      <StateBlock icon={icon} tone="neutral" title={t('wallet.emptyTitle')}>
        <p className={stateText}>{t('wallet.empty')}</p>
        <Link to="/" className={stateButton}>
          {t('history.browse')}
        </Link>
      </StateBlock>
    );
  }
  if (more) {
    return (
      <StateBlock
        icon={<ListFilter size={28} aria-hidden="true" />}
        tone="neutral"
        title={t(`history.empty.${filter}More`, { count })}
      >
        <p className={stateText}>{t('history.empty.more')}</p>
        <button type="button" onClick={onMore} className={stateButton}>
          {t('history.loadOlder')}
        </button>
      </StateBlock>
    );
  }
  return (
    <StateBlock icon={icon} tone="neutral" title={t(`history.empty.${filter}Title`)}>
      <p className={stateText}>{t(`history.empty.${filter}`)}</p>
      {filter === 'added' && (
        <Link to="/wallet/add" className={stateButton}>
          {t('wallet.add')}
        </Link>
      )}
    </StateBlock>
  );
}

export default function HistoryScreen() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const history = useInfiniteQuery(historyQuery);
  const [filter, setFilter] = useState<Filter>('all');
  const [reloaded, setReloaded] = useState(false);
  const end = useRef<HTMLDivElement | null>(null);

  const pageError = history.isFetchNextPageError ? history.error : null;
  const badCursor = isApiError(pageError) && pageError.status === 422;
  useEffect(() => {
    if (!badCursor) return;
    // The cursor no longer matches the list (it changed meanwhile), so the list starts again from the top.
    void client
      .resetQueries({ queryKey: historyQuery.queryKey, exact: true })
      .then(() => setReloaded(true));
  }, [badCursor, client]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = history;
  useEffect(() => {
    const target = end.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (
        entries.some((entry) => entry.isIntersecting) &&
        hasNextPage &&
        !isFetchingNextPage &&
        !pageError
      ) {
        void fetchNextPage();
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, pageError]);

  const all = history.data?.pages.flatMap((page) => page.data) ?? [];
  const rows = filtered(all, filter);
  const tooMany = isApiError(pageError, 'TOO_MANY_REQUESTS') ? pageError : null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('history.title')} fallback="/wallet" />
      <div className="px-4">
        <OfflineBanner
          className="m-0 mb-3"
          lead={t('offline.lead')}
          message={t('history.offline', {
            time: `${weekdayDay(history.dataUpdatedAt)}, ${clock(history.dataUpdatedAt)}`,
          })}
        />
        <div
          role="group"
          aria-label={t('history.filters')}
          className="flex gap-2 overflow-x-auto pb-2"
        >
          {filters.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
              className={cn(
                'min-h-11 flex-none rounded-full border px-4 text-[0.875rem] font-semibold',
                filter === item
                  ? 'border-pri bg-pri text-pri-fg'
                  : 'border-line-strong bg-card text-fg',
              )}
            >
              {t(`history.${item}`)}
            </button>
          ))}
        </div>
        {reloaded && (
          <p role="status" className="m-0 mb-2 rounded-card bg-soft px-3 py-2.5 text-[0.875rem]">
            {t('history.reloaded')}
          </p>
        )}
        {filter !== 'all' && rows.length > 0 && (
          <p className="m-0 mb-1 text-[0.8125rem] text-muted">
            {t('history.loaded', { count: all.length })}
          </p>
        )}
        {history.isPending ? (
          <WalletSkeleton label={t('wallet.loading')} />
        ) : history.isError && !history.data ? (
          <StateBlock
            icon={<CircleAlert size={28} aria-hidden="true" />}
            tone="bad"
            title={t('wallet.errorTitle')}
          >
            <p className={stateText}>{t('wallet.error')}</p>
            <button type="button" onClick={() => void history.refetch()} className={stateButton}>
              {t('common.tryAgain')}
            </button>
          </StateBlock>
        ) : rows.length === 0 ? (
          <Empty
            filter={filter}
            more={!!hasNextPage}
            count={all.length}
            onMore={() => void fetchNextPage()}
          />
        ) : (
          <ul aria-label={t('history.title')} className="m-0 list-none p-0">
            {rows.map((row) => (
              <HistoryItem key={row.group_ulid} row={row} />
            ))}
          </ul>
        )}
        <div ref={end} className="pb-6">
          {tooMany ? (
            <Wait seconds={tooMany.retryAfter ?? 60} />
          ) : pageError && !badCursor ? (
            <div className="grid justify-items-center py-3">
              <p className="m-0 text-[0.875rem] text-muted">{t('history.moreFailed')}</p>
              <button
                type="button"
                onClick={() => void fetchNextPage()}
                className="mt-1 min-h-11 font-bold text-pri-ink"
              >
                {t('common.tryAgain')}
              </button>
            </div>
          ) : isFetchingNextPage ? (
            <p role="status" className="m-0 py-3 text-center text-[0.875rem] text-muted">
              {t('history.loadingMore')}
            </p>
          ) : hasNextPage && rows.length > 0 ? (
            <button
              type="button"
              onClick={() => void fetchNextPage()}
              className="min-h-11 w-full font-bold text-pri-ink"
            >
              {t('history.loadOlder')}
            </button>
          ) : history.isSuccess && rows.length > 0 ? (
            <p className="m-0 py-3 text-center text-[0.875rem] text-muted">{t('history.end')}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
