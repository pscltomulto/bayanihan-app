import { CircleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { MapView } from '@/map/MapView';
import { cityCenter } from '@/map/areas';
import { nextRadius, roughly, useFeed, type Filters, type Position } from '@/tasks/feed';
import { TaskCard } from '@/tasks/TaskCard';

const zoomFor = (filters: Filters) =>
  filters.area === 'near' ? ({ 1: 14.5, 3: 13, 5: 12.3, 10: 11.3 } as const)[filters.radius] : 12.6;

// The full map: up to 50 tasks with the same filters, each drawn as its approximate area.
export function MapPanel({
  filters,
  position,
  onFilters,
  className,
}: {
  filters: Filters;
  position: Position | null;
  onFilters: (next: Filters) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const feed = useFeed(filters, position, 50);
  const tasks = feed.data?.pages[0]?.data ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const card = tasks.find((task) => task.ulid === selected);
  const near = filters.area === 'near' && position;
  const wider = near ? nextRadius(filters.radius) : null;
  const notice =
    'absolute inset-x-3 top-3 z-10 rounded-card bg-card px-3 py-2.5 text-[0.875rem] shadow';

  return (
    <div className={className}>
      <div className="relative h-full overflow-hidden rounded-card border border-line">
        <MapView
          className="h-full"
          interactive
          tasks={tasks.map((task) => ({
            ulid: task.ulid,
            title: task.title,
            points: task.points,
            place: task.barangay.name,
            approx_location: task.approx_location,
          }))}
          center={near ? roughly(position) : cityCenter}
          zoom={zoomFor(filters)}
          me={near ? position : null}
          selected={selected}
          onSelect={setSelected}
        />
        {feed.isPending && feed.fetchStatus === 'fetching' ? (
          <p role="status" className={notice}>
            {t('map.loading')}
          </p>
        ) : feed.isError && !feed.data ? (
          <div role="alert" className={notice}>
            <p className="m-0 flex items-center gap-2 font-semibold">
              <CircleAlert size={18} aria-hidden="true" className="flex-none text-bad-ink" />
              {t('map.errorTitle')}
            </p>
            <button
              type="button"
              onClick={() => void feed.refetch()}
              className="mt-2 min-h-11 rounded-control border border-line px-4 font-bold"
            >
              {t('common.tryAgain')}
            </button>
          </div>
        ) : near && feed.data && tasks.length === 0 ? (
          <div className={notice}>
            <p className="m-0 font-semibold">{t('map.noneNear', { km: filters.radius })}</p>
            {wider && (
              <button
                type="button"
                onClick={() => onFilters({ ...filters, radius: wider })}
                className="mt-2 min-h-11 rounded-control border border-line px-4 font-bold"
              >
                {t('map.showWithin', { km: wider })}
              </button>
            )}
          </div>
        ) : filters.area !== 'near' ? (
          <p className={notice}>
            <Trans i18nKey="map.wholeCity" components={{ b: <b /> }} />
          </p>
        ) : null}
        <p className="absolute bottom-7 left-2 z-10 m-0 rounded-full bg-card/90 px-2.5 py-1 text-[0.75rem] font-semibold">
          {t('map.approxOnly')}
        </p>
        {card && (
          <div
            role="group"
            aria-label={t('map.selected')}
            className="absolute inset-x-3 bottom-15 z-10"
          >
            <button
              type="button"
              aria-label={t('map.close')}
              onClick={() => setSelected(null)}
              className="absolute -top-3 -right-1 z-10 grid size-11 place-items-center"
            >
              <span className="grid size-7 place-items-center rounded-full bg-fg text-bg">
                <X size={16} aria-hidden="true" />
              </span>
            </button>
            <TaskCard task={card} />
          </div>
        )}
      </div>
    </div>
  );
}
