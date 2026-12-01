import { act, render, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { routes } from '@/app/router';

// The router empties a route's lazy object once it has loaded, so each test router gets copies.
function fresh(list: RouteObject[]): RouteObject[] {
  return list.map((route) => ({
    ...route,
    lazy: route.lazy && typeof route.lazy === 'object' ? { ...route.lazy } : route.lazy,
    children: route.children && fresh(route.children),
  })) as RouteObject[];
}

function withExtraScreens(extra: RouteObject[]): RouteObject[] {
  return fresh(routes).map((shell) => ({
    ...shell,
    children: shell.children?.map((frame) => ({
      ...frame,
      children: [...extra, ...(frame.children ?? [])],
    })),
  })) as RouteObject[];
}

export async function renderRoute(path: string, extraScreens: RouteObject[] = []) {
  const router = createMemoryRouter(withExtraScreens(extraScreens), { initialEntries: [path] });
  const view = render(<RouterProvider router={router} />);
  await waitFor(() => expect(router.state.initialized).toBe(true));
  await act(() => Promise.resolve());
  return { router, ...view };
}
