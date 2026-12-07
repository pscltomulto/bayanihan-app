import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const canvas = vi.hoisted((): { mode: 'renders' | 'throws' | 'missing' } => ({ mode: 'renders' }));

function canvasModule() {
  if (canvas.mode === 'missing') throw new Error('Failed to fetch dynamically imported module');
  return {
    default: () => {
      if (canvas.mode === 'throws') throw new Error('Failed to initialize WebGL');
      return null;
    },
  };
}

const tasks = [
  {
    ulid: '01JTASK000000000000000000A',
    title: 'Carry groceries',
    points: 250,
    place: 'Piapi',
    approx_location: { lat: 9.3, lng: 123.3, radius_m: 300 },
  },
];

async function view() {
  vi.resetModules();
  vi.doMock('@/map/map', canvasModule);
  const { MapView } = await import('./MapView');
  render(<MapView tasks={tasks} center={{ lat: 9.3, lng: 123.3 }} zoom={13} />);
}

describe('MapView when the map cannot start', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('shows the fallback line when the map chunk fails to load', async () => {
    canvas.mode = 'missing';
    await view();
    expect(
      await screen.findByText('The map needs a connection. The list still works.'),
    ).toBeVisible();
  });

  it('shows the fallback line when the map throws while starting', async () => {
    canvas.mode = 'throws';
    await view();
    expect(
      await screen.findByText('The map needs a connection. The list still works.'),
    ).toBeVisible();
  });

  it.each(['missing', 'throws'] as const)(
    'tries the map again when the phone comes back online (%s)',
    async (mode) => {
      canvas.mode = mode;
      await view();
      await screen.findByText('The map needs a connection. The list still works.');
      canvas.mode = 'renders';
      const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      act(() => void window.dispatchEvent(new Event('offline')));
      onLine.mockReturnValue(true);
      act(() => void window.dispatchEvent(new Event('online')));
      expect(await screen.findByRole('link', { name: 'OpenStreetMap contributors' })).toBeVisible();
      expect(
        screen.queryByText('The map needs a connection. The list still works.'),
      ).not.toBeInTheDocument();
    },
  );
});
