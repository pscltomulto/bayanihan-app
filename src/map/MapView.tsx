import { MapPinOff } from 'lucide-react';
import { Component, lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { points } from '@/tasks/format';
import type { ApproxLocation } from '@/tasks/types';
import { areasOf } from './areas';

const load = () => import('./map');
let MapCanvas = lazy(load);

// A map chunk that fails to load, or a map that throws while drawing, falls back like a map that is down.
class MapFailure extends Component<{ onError: () => void; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // A failed chunk stays failed inside lazy(), so the next try needs a fresh one.
    MapCanvas = lazy(load);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export type MapArea = {
  ulid: string;
  title: string;
  points: number;
  place: string;
  approx_location: ApproxLocation;
};

export function MapView({
  tasks,
  center,
  zoom,
  interactive = false,
  me,
  selected,
  onSelect,
  className,
  fallback,
}: {
  tasks: MapArea[];
  center: { lat: number; lng: number };
  zoom: number;
  interactive?: boolean;
  me?: { lat: number; lng: number } | null;
  selected?: string | null;
  onSelect?: (ulid: string) => void;
  className?: string;
  // What shows instead of the map when it cannot load (offline, tile host down); null hides the map.
  fallback?: ReactNode;
}) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const [failed, setFailed] = useState(false);
  const [wasOnline, setWasOnline] = useState(online);
  if (online !== wasOnline) {
    setWasOnline(online);
    if (online) setFailed(false);
  }
  const areas = useMemo(() => areasOf(tasks), [tasks]);

  const down = !online || failed;
  if (down && fallback === null) return null;
  return (
    <div
      role="region"
      aria-label={t('map.label')}
      className={cn('relative overflow-hidden bg-soft', className)}
    >
      {down ? (
        (fallback ?? (
          <p className="m-0 flex h-full items-center justify-center gap-2 px-4 text-center text-[0.875rem] text-muted">
            <MapPinOff size={18} aria-hidden="true" className="flex-none" />
            {t('map.needsConnection')}
          </p>
        ))
      ) : (
        <>
          <MapFailure onError={() => setFailed(true)}>
            <Suspense
              fallback={
                <p role="status" className="sr-only">
                  {t('map.loading')}
                </p>
              }
            >
              <MapCanvas
                areas={areas}
                center={center}
                zoom={zoom}
                interactive={interactive}
                me={me}
                selected={selected}
                onSelect={onSelect}
                onError={() => setFailed(true)}
              />
            </Suspense>
          </MapFailure>
          {/* Credits stay put while the map loads, so the page's controls do not change under the keyboard. */}
          <p className="absolute right-1 bottom-1 z-10 m-0 rounded-full bg-card/90 px-2 py-0.5 text-[0.6875rem] leading-tight text-muted">
            <a
              href="https://openfreemap.org"
              target="_blank"
              rel="noreferrer"
              className="text-muted underline"
            >
              OpenFreeMap
            </a>{' '}
            ©{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className="text-muted underline"
            >
              {t('map.osm')}
            </a>
          </p>
        </>
      )}
      {interactive && onSelect && tasks.length > 0 && (
        <ul aria-label={t('map.areas')} className="m-0 list-none p-0">
          {tasks.map((task) => (
            <li key={task.ulid}>
              <button
                type="button"
                onClick={() => onSelect(task.ulid)}
                className="sr-only focus:not-sr-only focus:absolute focus:inset-x-2 focus:top-2 focus:z-20 focus:shadow focus:rounded-control focus:bg-card focus:px-3 focus:py-2 focus:text-[0.875rem] focus:font-bold"
              >
                {t('map.area', {
                  place: task.place,
                  title: task.title,
                  points: points(task.points),
                })}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
