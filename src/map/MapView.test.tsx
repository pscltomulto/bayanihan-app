import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const canvas = vi.hoisted((): { mode: 'renders' | 'throws' | 'missing' } => ({ mode: 'renders' }));

vi.mock('@/map/map', () => {
  if (canvas.mode === 'missing') throw new Error('Failed to fetch dynamically imported module');
  return {
    default: () => {
      if (canvas.mode === 'throws') throw new Error('Failed to initialize WebGL');
      return null;
    },
  };
});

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
});
