import {
  Map as MapLibre,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { areasOf } from './areas';

// MapLibre looks for its worker next to its own file, which a bundle does not keep; a same-origin URL also keeps the CSP at worker-src 'self'.
setWorkerUrl(workerUrl);

const styles = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

export type MapCanvasProps = {
  areas: ReturnType<typeof areasOf>;
  center: { lat: number; lng: number };
  zoom: number;
  interactive: boolean;
  me?: { lat: number; lng: number } | null;
  selected?: string | null;
  onSelect?: (ulid: string) => void;
  onError?: () => void;
};

const darkQuery = '(prefers-color-scheme: dark)';

function dark() {
  return window.matchMedia?.(darkQuery).matches === true;
}

// Before load only the style or a whole source failing means the map cannot start; one tile or glyph does not.
function fatal(event: unknown) {
  const { sourceId, tile, error } = event as {
    sourceId?: string;
    tile?: unknown;
    error?: { url?: string };
  };
  if (tile) return false;
  return Boolean(sourceId) || (error?.url ?? '').includes('/styles/');
}

function point(at: { lat: number; lng: number } | null | undefined) {
  return {
    type: 'FeatureCollection' as const,
    features: at
      ? [
          {
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [at.lng, at.lat] },
            properties: {},
          },
        ]
      : [],
  };
}

export default function MapCanvas({
  areas,
  center,
  zoom,
  interactive,
  me,
  selected,
  onSelect,
  onError,
}: MapCanvasProps) {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<MapLibre | null>(null);
  const ready = useRef(false);
  const drawn = useRef(false);
  const latest = useRef({ areas, me, selected, onSelect, onError });
  useLayoutEffect(() => {
    latest.current = { areas, me, selected, onSelect, onError };
  });

  useEffect(() => {
    if (!box.current) return;
    let made: MapLibre;
    try {
      made = new MapLibre({
        container: box.current,
        style: dark() ? styles.dark : styles.light,
        center: [center.lng, center.lat],
        zoom,
        interactive,
        keyboard: false,
        // MapView shows the credit itself, outside this aria-hidden box and never collapsed.
        attributionControl: false,
      });
    } catch {
      // No WebGL on this phone: the list and the place names still work.
      latest.current.onError?.();
      return;
    }
    map.current = made;
    // The canvas sits in an aria-hidden box; keyboard users reach the areas through the list of area buttons.
    made.getCanvas().tabIndex = -1;
    // A theme change loads a whole new style; until it arrives, a failure leaves no map to keep.
    let restyling = false;
    made.on('error', (event) => {
      if ((!ready.current || restyling) && fatal(event)) latest.current.onError?.();
    });
    made.on('load', () => {
      ready.current = true;
    });
    // A new style drops the areas, so they are drawn again after every style, including a theme change.
    made.on('style.load', () => {
      restyling = false;
      const color = dark() ? '#7FB89A' : '#2F6F4E';
      made.addSource('areas', { type: 'geojson', data: latest.current.areas });
      made.addSource('me', { type: 'geojson', data: point(latest.current.me) });
      made.addLayer({
        id: 'areas-fill',
        type: 'fill',
        source: 'areas',
        paint: { 'fill-color': color, 'fill-opacity': 0.18 },
      });
      made.addLayer({
        id: 'areas-line',
        type: 'line',
        source: 'areas',
        paint: { 'line-color': color, 'line-width': 1.5 },
      });
      made.addLayer({
        id: 'areas-selected',
        type: 'line',
        source: 'areas',
        filter: ['==', ['get', 'ulid'], latest.current.selected ?? ''],
        paint: { 'line-color': color, 'line-width': 4 },
      });
      made.addLayer({
        id: 'me',
        type: 'circle',
        source: 'me',
        paint: {
          'circle-radius': 7,
          'circle-color': '#1D4ED8',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
        },
      });
      drawn.current = true;
      if (box.current) box.current.dataset.map = 'loaded';
    });
    const scheme = window.matchMedia?.(darkQuery);
    const restyle = () => {
      drawn.current = false;
      restyling = true;
      made.setStyle(dark() ? styles.dark : styles.light, { diff: false });
    };
    scheme?.addEventListener('change', restyle);
    if (interactive) {
      made.on('click', 'areas-fill', (event: MapLayerMouseEvent) => {
        const ulid: unknown = event.features?.[0]?.properties.ulid;
        if (typeof ulid === 'string') latest.current.onSelect?.(ulid);
      });
      made.on('mouseenter', 'areas-fill', () => (made.getCanvas().style.cursor = 'pointer'));
      made.on('mouseleave', 'areas-fill', () => (made.getCanvas().style.cursor = ''));
    }
    return () => {
      scheme?.removeEventListener('change', restyle);
      ready.current = false;
      drawn.current = false;
      made.remove();
      map.current = null;
    };
    // The map is made once; data and the view follow through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!drawn.current || !map.current) return;
    void map.current.getSource<GeoJSONSource>('areas')?.setData(areas);
    void map.current.getSource<GeoJSONSource>('me')?.setData(point(me));
    map.current.setFilter('areas-selected', ['==', ['get', 'ulid'], selected ?? '']);
  }, [areas, me, selected]);

  useEffect(() => {
    map.current?.easeTo({ center: [center.lng, center.lat], zoom });
  }, [center.lat, center.lng, zoom]);

  return <div ref={box} aria-hidden="true" className="absolute inset-0" />;
}
