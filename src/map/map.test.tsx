import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.unmock('@/map/map');
vi.mock('maplibre-gl', () => ({
  setWorkerUrl: () => {},
  Map: class {
    constructor() {
      throw new Error('Failed to initialize WebGL');
    }
  },
}));
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?url', () => ({ default: '/worker.mjs' }));

it('reports a map that cannot be made instead of throwing', async () => {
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
  expect(onError).toHaveBeenCalledOnce();
});
