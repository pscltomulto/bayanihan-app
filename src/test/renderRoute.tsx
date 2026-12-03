import { QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import {
  createMemoryRouter,
  RouterProvider,
  type InitialEntry,
  type RouteObject,
} from 'react-router';
import { routes } from '@/app/router';
import { createQueryClient } from '@/auth/queryClient';

// The router empties a route's lazy object once it has loaded, so each test router gets copies.
function fresh(list: RouteObject[], extra: RouteObject[]): RouteObject[] {
  return list.map((route) => ({
    ...route,
    lazy: route.lazy && typeof route.lazy === 'object' ? { ...route.lazy } : route.lazy,
    children:
      route.children &&
      (route.id === 'screens'
        ? [...extra, ...fresh(route.children, [])]
        : fresh(route.children, extra)),
  })) as RouteObject[];
}

export function freshRoutes() {
  return fresh(routes, []);
}

export async function renderRoute(path: InitialEntry, extraScreens: RouteObject[] = []) {
  const client = createQueryClient();
  const router = createMemoryRouter(fresh(routes, extraScreens), { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await waitFor(
    () => {
      expect(router.state.initialized).toBe(true);
      expect(document.querySelector('main h1')).not.toBeNull();
    },
    { timeout: 15_000 },
  );
  return { router, client, ...view };
}
