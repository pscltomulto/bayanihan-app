import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  List,
  Map as MapIcon,
  MapPin,
  SlidersHorizontal,
  UserRound,
  X,
} from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { useMe } from '@/auth/session';
import { hideSetupCard, isSetupCardHidden } from '@/auth/visit';
import { FormAlert } from '@/components/forms/FormAlert';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { cityCenter } from '@/map/areas';
import { MapView } from '@/map/MapView';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { barangaysQuery, categoriesQuery } from '@/screens/profile/lists';
import {
  activeFilterCount,
  feedKey,
  filtersFromSearch,
  keepFirstPage,
  LocateError,
  locate,
  nearRemembered,
  nextRadius,
  rememberNear,
  roughly,
  searchFromFilters,
  useFeed,
  usePosition,
  type Filters,
} from '@/tasks/feed';
import { points } from '@/tasks/format';
import { TaskCard, TaskCardSkeleton } from '@/tasks/TaskCard';
import { FeedError, FeedOffline, NothingMatches, QuietDay } from './browse/FeedStates';
import { FilterSheet } from './browse/FilterSheet';
import { MapPanel } from './browse/MapPanel';
import { usePullToRefresh } from './browse/usePullToRefresh';
import { canObserve, useInView } from './browse/useInView';

function SetupCard({ missing }: { missing: number }) {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(isSetupCardHidden);
  if (hidden) return null;
  return (
    <section
      aria-labelledby="setup-card-title"
      className="mx-4 mb-3 flex items-center gap-2.5 rounded-card bg-pri-soft py-2.5 pr-1.5 pl-3 text-pri-ink lg:mx-6"
    >
      <span className="grid size-8 flex-none place-items-center rounded-[8px] bg-card text-fg">
        <UserRound size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="setup-card-title" className="m-0 text-[0.875rem] font-bold text-fg">
          {t('setupCard.title')}
        </h2>
        <p className="m-0 text-[0.75rem] text-fg">
          {t('setupCard.progress', { done: 5 - missing })}
        </p>
      </div>
      <Link
        to="/profile"
        className="relative inline-flex min-h-9 flex-none items-center rounded-control bg-pri px-3 text-[0.8125rem] font-bold text-pri-fg before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
      >
        {t('setupCard.continue')}
      </Link>
      <button
        type="button"
        aria-label={t('setupCard.hide')}
        onClick={() => {
          hideSetupCard();
          setHidden(true);
        }}
        className="grid size-11 flex-none place-items-center rounded-full text-fg"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </section>
  );
}

const chip =
  'inline-flex min-h-11 items-center gap-1.5 rounded-full bg-pri-soft pr-2 pl-3.5 text-[0.875rem] font-semibold text-pri-ink';

const toolButton =
  'relative inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong bg-card text-[0.875rem] font-semibold whitespace-nowrap text-fg';

const quietButton =
  'min-h-11 rounded-control border border-line bg-card px-4 text-[0.875rem] font-bold text-fg';

export function useBrowseFilters() {
  const [search, setSearch] = useSearchParams();
  const filters = useMemo(() => filtersFromSearch(search), [search]);
  const view = search.get('view') === 'map' ? 'map' : 'list';
  const write = (next: Filters, nextView: 'list' | 'map') => {
    const params = searchFromFilters(next);
    if (nextView === 'map') params.set('view', 'map');
    setSearch(params, { replace: true, preventScrollReset: true });
  };
  const setFilters = (next: Filters) => {
    rememberNear(next.area === 'near');
    write(next, view);
  };
  const setView = (nextView: 'list' | 'map') => write(filters, nextView);
  return [filters, setFilters, view, setView] as const;
}

// Near me is asked for only when chosen; once on, it is remembered and asked again on the next visit.
function useNearMe(filters: Filters, setFilters: (next: Filters) => void) {
  const position = usePosition();
  const [failure, setFailure] = useState<LocateError['reason'] | null>(null);
  const asked = useRef(false);
  const latest = useRef({ filters, setFilters });
  useEffect(() => {
    latest.current = { filters, setFilters };
  });

  const [search] = useSearchParams();
  const remembered = search.size === 0 && nearRemembered();
  const wantsNear = filters.area === 'near' || remembered;

  useEffect(() => {
    if (!wantsNear || position || asked.current) return;
    asked.current = true;
    locate().then(
      () => {
        rememberNear(true);
        const current = latest.current;
        if (current.filters.area !== 'near') {
          current.setFilters({ ...current.filters, area: 'near', sort: 'nearest' });
        }
      },
      (error: unknown) => {
        setFailure(error instanceof LocateError ? error.reason : 'off');
        const current = latest.current;
        current.setFilters({ ...current.filters, area: 'all', barangay: null, sort: 'newest' });
      },
    );
  }, [wantsNear, position]);

  return { position, failure, finding: wantsNear && !position && !failure };
}

export default function BrowseScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const [filters, setFilters, view, setView] = useBrowseFilters();
  const { position, failure, finding } = useNearMe(filters, setFilters);
  const feed = useFeed(filters, position);
  const categories = useQuery({
    ...categoriesQuery(me?.language ?? 'en'),
    enabled: !!filters.category,
  });
  const barangays = useQuery({ ...barangaysQuery, enabled: filters.area === 'barangay' });
  const place =
    filters.area === 'barangay'
      ? (barangays.data?.find((item) => item.key === filters.barangay)?.name ?? null)
      : null;

  const tasks = feed.data?.pages.flatMap((page) => page.data) ?? [];
  const tooMany = isApiError(feed.error, 'TOO_MANY_REQUESTS') ? feed.error : null;
  const refusal = useMemo(
    () => (tooMany ? deadlineIn(tooMany.retryAfter ?? 60, feed.errorUpdatedAt) : null),
    [tooMany, feed.errorUpdatedAt],
  );
  const wait = useCountdown(refusal);

  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    if (!online || feed.isFetching || wait > 0) return;
    keepFirstPage(client, feedKey(filters, position, 20));
    setRefreshing(true);
    void feed.refetch().finally(() => setRefreshing(false));
  };
  const pull = usePullToRefresh(refresh, online && tasks.length > 0);

  const loadMore = () => {
    if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.isFetchNextPageError) {
      void feed.fetchNextPage();
    }
  };
  const sentinel = useInView<HTMLDivElement>(loadMore, {
    enabled: !!feed.hasNextPage && online,
    watch: feed.data?.pages.length,
  });

  const categoryLabel =
    categories.data?.find((item) => item.key === filters.category)?.label ?? filters.category;
  const minLabel = filters.min ? t('browse.minChip', { min: points(filters.min) }) : null;
  const summary = [
    filters.category && categoryLabel,
    minLabel,
    filters.area === 'near'
      ? t('browse.within', { km: filters.radius })
      : filters.area === 'barangay' && place,
  ]
    .filter(Boolean)
    .join(' · ');

  const [filtering, setFiltering] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const openFilters = (button: HTMLButtonElement) => {
    opener.current = button;
    setFiltering(true);
  };
  const area =
    filters.area === 'near'
      ? t('browse.nearMe', { km: filters.radius })
      : filters.area === 'barangay'
        ? (place ?? t('browse.sheet.pickBarangay'))
        : t('browse.allDumaguete');
  const count = activeFilterCount(filters);

  const showSkeletons = finding || (feed.isPending && feed.fetchStatus === 'fetching');
  const wider = filters.area === 'near' ? nextRadius(filters.radius) : null;

  return (
    <div {...pull.handlers}>
      <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 lg:mx-6">
        <button
          type="button"
          aria-label={t('browse.areaLabel', { area })}
          onClick={(event) => openFilters(event.currentTarget)}
          className={cn(toolButton, 'min-w-0 px-3.5')}
        >
          <MapPin size={16} aria-hidden="true" className="flex-none" />
          <span className="truncate">{area}</span>
          <ChevronDown size={16} aria-hidden="true" className="flex-none" />
        </button>
        <button
          type="button"
          aria-label={count > 0 ? t('browse.filtersOn', { count }) : t('browse.filters')}
          onClick={(event) => openFilters(event.currentTarget)}
          className={cn(toolButton, 'size-11 flex-none justify-center')}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[0.75rem] font-bold text-bad-fg"
            >
              {count}
            </span>
          )}
        </button>
        <ToggleGroup.Root
          type="single"
          value={view}
          onValueChange={(value) => value && setView(value as 'list' | 'map')}
          aria-label={t('map.viewLabel')}
          className="ml-auto flex flex-none overflow-hidden rounded-control border border-line-strong bg-card"
        >
          {(['list', 'map'] as const).map((value) => (
            <ToggleGroup.Item
              key={value}
              value={value}
              aria-label={value === 'list' ? t('map.list') : t('map.view')}
              className="grid h-[2.625rem] w-11 place-items-center text-muted data-[state=on]:bg-pri-soft data-[state=on]:text-pri-ink"
            >
              {value === 'list' ? (
                <List size={18} aria-hidden="true" />
              ) : (
                <MapIcon size={18} aria-hidden="true" />
              )}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
      </div>
      <FilterSheet
        open={filtering}
        onOpenChange={setFiltering}
        filters={filters}
        language={me?.language ?? 'en'}
        onApply={setFilters}
        returnFocusTo={opener}
      />
      {me && me.tier === 0 && <SetupCard missing={me.missing.length} />}
      <OfflineBanner
        lead={t('offline.lead')}
        message={
          feed.data
            ? t('browse.offline', { time: clock(feed.dataUpdatedAt) })
            : t('browse.offlineCold')
        }
      />
      {activeFilterCount(filters) > 0 && (
        <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 lg:mx-6">
          {filters.category && (
            <button
              type="button"
              className={chip}
              aria-label={t('browse.remove', { filter: categoryLabel })}
              onClick={() => setFilters({ ...filters, category: null })}
            >
              {categoryLabel}
              <X size={18} aria-hidden="true" />
            </button>
          )}
          {minLabel && (
            <button
              type="button"
              className={chip}
              aria-label={t('browse.remove', { filter: minLabel })}
              onClick={() => setFilters({ ...filters, min: null })}
            >
              {minLabel}
              <X size={18} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="min-h-11 px-2 text-[0.875rem] font-bold text-pri-ink"
            onClick={() => setFilters({ ...filters, category: null, min: null })}
          >
            {t('browse.clear')}
          </button>
        </div>
      )}
      {failure && (
        <FormAlert tone="warn" className="mx-4 mb-3 lg:mx-6">
          {failure === 'blocked' ? t('browse.blocked') : t('browse.locationOff')}
        </FormAlert>
      )}
      <RetryNotice seconds={wait} deadline={refusal} className="mx-4 mb-3 lg:mx-6">
        {(time) => <Trans i18nKey="browse.tooMany" components={{ time: <>{time}</> }} />}
      </RetryNotice>
      <p role="status" className="sr-only">
        {finding ? t('browse.finding') : refreshing ? t('browse.refreshing') : ''}
      </p>
      {(pull.distance > 0 || refreshing) && (
        <p
          aria-hidden="true"
          className="m-0 mb-2 overflow-hidden text-center text-[0.875rem] font-semibold text-muted"
          style={refreshing ? undefined : { height: Math.min(pull.distance, 64) }}
        >
          {refreshing ? t('browse.refreshing') : t('browse.pull')}
        </p>
      )}

      <div
        className={cn(
          view === 'map' && 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-2 lg:pr-6',
        )}
      >
        <section
          aria-label={t('browse.list')}
          className={cn('px-4 pb-4 lg:px-6', view === 'map' && 'max-lg:hidden')}
        >
          {view === 'list' && tasks.length > 0 && (
            <div className="mb-3 overflow-hidden rounded-card border border-line bg-card">
              <MapView
                className="h-28"
                tasks={tasks.map((task) => ({
                  ulid: task.ulid,
                  title: task.title,
                  points: task.points,
                  place: task.barangay.name,
                  approx_location: task.approx_location,
                }))}
                center={filters.area === 'near' && position ? roughly(position) : cityCenter}
                zoom={filters.area === 'near' ? 13 : 12.3}
              />
              <div className="flex items-center justify-between gap-2 px-3 py-1.5">
                <span className="text-[0.8125rem] text-muted">{t('map.approxOnly')}</span>
                <button
                  type="button"
                  onClick={() => setView('map')}
                  className="min-h-11 px-1 text-[0.875rem] font-bold text-pri-ink"
                >
                  {t('map.open')}
                </button>
              </div>
            </div>
          )}
          {showSkeletons ? (
            <div className="grid gap-3" aria-busy="true">
              {[0, 1, 2].map((index) => (
                <TaskCardSkeleton key={index} />
              ))}
            </div>
          ) : feed.isPending && !online ? (
            <FeedOffline />
          ) : !feed.data ? (
            feed.isError && !tooMany ? (
              <FeedError onRetry={() => void feed.refetch()} />
            ) : null
          ) : tasks.length === 0 ? (
            activeFilterCount(filters) > 0 ? (
              <NothingMatches
                summary={summary}
                onClear={() => setFilters({ ...filters, category: null, min: null })}
              />
            ) : (
              <QuietDay filters={filters} place={place} onChange={setFilters} />
            )
          ) : (
            <>
              <ul className="m-0 grid list-none gap-3 p-0">
                {tasks.map((task) => (
                  <li key={task.ulid}>
                    <TaskCard task={task} />
                  </li>
                ))}
              </ul>
              {feed.isFetchingNextPage && (
                <div className="mt-3 grid gap-3" aria-busy="true">
                  <p role="status" className="sr-only">
                    {t('browse.loadingMore')}
                  </p>
                  <TaskCardSkeleton />
                </div>
              )}
              {feed.hasNextPage ? (
                <div ref={sentinel} className="mt-3 grid justify-items-center">
                  {!canObserve() && !feed.isFetchingNextPage && (
                    <button type="button" onClick={loadMore} className={quietButton}>
                      {t('browse.showMore')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-4 grid justify-items-center gap-2 text-center">
                  <p className="m-0 text-[0.875rem] text-muted">
                    {filters.area === 'near'
                      ? t('browse.endNear', { km: filters.radius })
                      : t('browse.endIn', { place: place ?? 'Dumaguete' })}
                  </p>
                  {wider && (
                    <button
                      type="button"
                      onClick={() => setFilters({ ...filters, radius: wider })}
                      className={quietButton}
                    >
                      {t('browse.widen', { km: wider })}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </section>
        {view === 'map' && (
          <MapPanel
            className="mx-4 mb-4 h-[calc(100dvh-15rem)] min-h-80 lg:sticky lg:top-4 lg:mx-0 lg:h-[calc(100dvh-9rem)]"
            filters={filters}
            position={position}
            onFilters={setFilters}
          />
        )}
      </div>
    </div>
  );
}
