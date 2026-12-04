import type { ApproxLocation } from '@/tasks/types';

// Dumaguete City hall area: the view when no position is known.
export const cityCenter = { lat: 9.3068, lng: 123.3054 };

type Polygon = { type: 'Polygon'; coordinates: [number, number][][] };

// Only approx_location is ever drawn; a task's exact location is not an input here.
export function areaCircle(area: ApproxLocation, steps = 48): Polygon {
  const earth = 6_371_000;
  const lat = (area.lat * Math.PI) / 180;
  const ring: [number, number][] = [];
  for (let step = 0; step <= steps; step++) {
    const angle = (2 * Math.PI * (step % steps)) / steps;
    const dy = (area.radius_m * Math.sin(angle)) / earth;
    const dx = (area.radius_m * Math.cos(angle)) / (earth * Math.cos(lat));
    ring.push([area.lng + (dx * 180) / Math.PI, area.lat + (dy * 180) / Math.PI]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

export function areasOf(
  tasks: { ulid: string; points: number; approx_location: ApproxLocation }[],
) {
  return {
    type: 'FeatureCollection' as const,
    features: tasks.map((task) => ({
      type: 'Feature' as const,
      id: task.ulid,
      geometry: areaCircle(task.approx_location),
      properties: { ulid: task.ulid, points: task.points },
    })),
  };
}
