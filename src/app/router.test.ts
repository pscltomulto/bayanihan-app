import type { RouteObject } from 'react-router';
import { describe, expect, test } from 'vitest';
import { routes } from './router';

function leaves(list: RouteObject[]): RouteObject[] {
  return list.flatMap((route) => (route.children ? leaves(route.children) : [route]));
}

describe('routes', () => {
  test('every screen is loaded on demand, so the first download stays small', () => {
    const screens = leaves(routes);
    expect(screens.length).toBeGreaterThan(0);
    for (const screen of screens) {
      const name = screen.path ?? (screen.index ? 'index' : '?');
      expect(screen.lazy, name).toBeDefined();
      expect(screen.element, name).toBeUndefined();
      expect(screen.Component, name).toBeUndefined();
    }
  });
});
