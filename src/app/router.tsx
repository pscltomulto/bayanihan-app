import type { RouteObject } from 'react-router';
import { AppShell } from './AppShell';
import { ScreenError } from './ScreenError';
import { ScreenFrame } from './ScreenFrame';

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      {
        element: <ScreenFrame />,
        errorElement: <ScreenError />,
        children: [
          {
            index: true,
            lazy: { Component: async () => (await import('@/screens/BrowseScreen')).default },
            handle: { title: 'Tasks near you' },
          },
          {
            path: 'my-tasks',
            lazy: { Component: async () => (await import('@/screens/MyTasksScreen')).default },
            handle: { title: 'My tasks' },
          },
          {
            path: 'post',
            lazy: { Component: async () => (await import('@/screens/PostScreen')).default },
            handle: { title: 'Post a task' },
          },
          {
            path: 'wallet',
            lazy: { Component: async () => (await import('@/screens/WalletScreen')).default },
            handle: { title: 'Wallet' },
          },
          {
            path: 'me',
            lazy: { Component: async () => (await import('@/screens/MeScreen')).default },
            handle: { title: 'Me' },
          },
          {
            path: 'notifications',
            lazy: {
              Component: async () => (await import('@/screens/NotificationsScreen')).default,
            },
            handle: { title: 'Notifications' },
          },
          {
            path: '*',
            lazy: { Component: async () => (await import('@/screens/NotFoundScreen')).default },
            handle: { title: 'Page not found' },
          },
        ],
      },
    ],
  },
];
