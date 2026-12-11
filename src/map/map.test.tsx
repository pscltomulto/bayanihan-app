import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (event?: unknown) => void;
type FakeMap = {
  fire: (name: string, event?: unknown) => void;
  setStyle: ReturnType<typeof vi.fn>;
  addLayer: ReturnType<typeof vi.fn>;
};

const fake = vi.hoisted((): { webgl: boolean; made: FakeMap[] } => ({ webgl: true, made: [] }));

vi.unmock('@/map/map');
vi.mock('maplibre-gl', () => ({
  setWorkerUrl: () => {},
  Map: class {
    handlers = new Map<string, Handler[]>();
    setStyle = vi.fn();
    addLayer = vi.fn();
    constructor() {
      if (!fake.webgl) throw new Error('Failed to initialize WebGL');
      fake.made.push(this);
    }
    on(name: string, ...rest: unknown[]) {
      const handler = rest[rest.length - 1] as Handler;
      this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler]);
    }
    fire(name: string, event?: unknown) {
      for (const handler of this.handlers.get(name) ?? []) handler(event);
    }
    getCanvas() {
      return document.createElement('canvas');
    }
    addSource() {}
    getSource() {
      return undefined;
    }
    setFilter() {}
    easeTo() {}
    remove() {}
  },
}));
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?url', () => ({ default: '/worker.mjs' }));

let scheme: { matches: boolean; listeners: (() => void)[] };

beforeEach(() => {
  fake.webgl = true;
  fake.made = [];
  scheme = { matches: false, listeners: [] };
  vi.stubGlobal(
    'matchMedia',
    () =>
      ({
        get matches() {
          return scheme.matches;
        },
        addEventListener: (_: string, listener: () => void) => scheme.listeners.push(listener),
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
});

afterEach(() => vi.unstubAllGlobals());

async function canvas() {
  const { default: MapCanvas } = await import('./map');
  const onError = vi.fn();
  render(
    <MapCanvas
      areas={{ type: 'FeatureCollection', features: [] }}
      center={{ lat: 9.3, lng: 123.3 }}
      zoom={13}
      interactive={false}
      onError={onError}
    />,
  );
  return { onError, map: fake.made[0]! };
}

const fetchFailed = (url: string) => ({
  error: Object.assign(new Error('Failed to fetch'), { url }),
});

describe('MapCanvas', () => {
  it('reports a map that cannot be made instead of throwing', async () => {
    fake.webgl = false;
    const { onError } = await canvas();
    expect(onError).toHaveBeenCalledOnce();
  });

  it('falls back before load when the style cannot be fetched', async () => {
    const { onError, map } = await canvas();
    map.fire('error', fetchFailed('https://tiles.openfreemap.org/styles/positron'));
    expect(onError).toHaveBeenCalledOnce();
  });

  it('falls back before load when a source fails', async () => {
    const { onError, map } = await canvas();
    map.fire('error', { sourceId: 'openmaptiles', error: new Error('Failed to fetch') });
    expect(onError).toHaveBeenCalledOnce();
  });

  it('keeps the map when one tile or glyph fails before load', async () => {
    const { onError, map } = await canvas();
    map.fire('error', { sourceId: 'openmaptiles', tile: {}, error: new Error('Failed to fetch') });
    map.fire(
      'error',
      fetchFailed('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf'),
    );
    expect(onError).not.toHaveBeenCalled();
  });

  it('falls back when the new style for a theme change cannot be fetched', async () => {
    const { onError, map } = await canvas();
    map.fire('style.load');
    map.fire('load');
    scheme.matches = true;
    act(() => scheme.listeners.forEach((listener) => listener()));
    map.fire('error', fetchFailed('https://tiles.openfreemap.org/styles/dark'));
    expect(onError).toHaveBeenCalledOnce();
  });

  it('keeps a loaded map whose theme change went through when a later source fails', async () => {
    const { onError, map } = await canvas();
    map.fire('style.load');
    map.fire('load');
    scheme.matches = true;
    act(() => scheme.listeners.forEach((listener) => listener()));
    map.fire('style.load');
    map.fire('error', { sourceId: 'openmaptiles', error: new Error('Failed to fetch') });
    expect(onError).not.toHaveBeenCalled();
  });

  it('follows a theme change and draws the areas again on the new style', async () => {
    const { map } = await canvas();
    map.fire('style.load');
    expect(map.addLayer).toHaveBeenCalledTimes(4);
    scheme.matches = true;
    act(() => scheme.listeners.forEach((listener) => listener()));
    expect(map.setStyle).toHaveBeenCalledWith('https://tiles.openfreemap.org/styles/dark', {
      diff: false,
    });
    map.fire('style.load');
    expect(map.addLayer).toHaveBeenCalledTimes(8);
  });
});
