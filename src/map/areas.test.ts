import { describe, expect, test } from 'vitest';
import { feedTasks, posterTask } from '@/test/msw/tasks';
import { areaCircle, areasOf, cityCenter } from './areas';

const metres = (a: [number, number], b: [number, number]) => {
  const rad = Math.PI / 180;
  const x = (b[0] - a[0]) * rad * Math.cos(((a[1] + b[1]) / 2) * rad);
  const y = (b[1] - a[1]) * rad;
  return Math.sqrt(x * x + y * y) * 6_371_000;
};

describe('map areas', () => {
  test('each task is a circle of its radius around approx_location', () => {
    const task = feedTasks[0]!;
    const ring = areaCircle(task.approx_location).coordinates[0]!;
    const center: [number, number] = [task.approx_location.lng, task.approx_location.lat];
    expect(ring.length).toBeGreaterThan(30);
    expect(ring[0]).toEqual(ring.at(-1));
    for (const point of ring) {
      expect(metres(center, point)).toBeCloseTo(task.approx_location.radius_m, -1);
    }
  });

  test('the poster’s exact pin is never read, even when it is there', () => {
    const exact = posterTask.location;
    const approx = posterTask.approx_location;
    expect(metres([exact.lng, exact.lat], [approx.lng, approx.lat])).toBeGreaterThan(50);
    const collection = areasOf([posterTask]);
    const ring = collection.features[0]!.geometry.coordinates[0]!.slice(0, -1);
    const middle: [number, number] = [
      ring.reduce((sum, [lng]) => sum + lng, 0) / ring.length,
      ring.reduce((sum, [, lat]) => sum + lat, 0) / ring.length,
    ];
    expect(metres(middle, [approx.lng, approx.lat])).toBeLessThan(1);
    expect(collection.features[0]!.properties).toEqual({
      ulid: posterTask.ulid,
      points: posterTask.points,
    });
  });

  test('the whole city is the fallback center', () => {
    expect(cityCenter).toEqual({ lat: 9.3068, lng: 123.3054 });
  });
});
