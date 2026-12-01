import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { routes } from '@/app/router';

function withExtraScreens(extra: RouteObject[]): RouteObject[] {
  return routes.map((shell) => ({
    ...shell,
    children: shell.children?.map((frame) => ({
      ...frame,
      children: [...extra, ...(frame.children ?? [])],
    })),
  })) as RouteObject[];
}

export function renderRoute(path: string, extraScreens: RouteObject[] = []) {
  const router = createMemoryRouter(withExtraScreens(extraScreens), { initialEntries: [path] });
  return { router, ...render(<RouterProvider router={router} />) };
}
