import type { RouteObject } from 'react-router';
import { AppShell } from './AppShell';
import { ScreenError } from './ScreenError';
import { ScreenFrame } from './ScreenFrame';
import BrowseScreen from '@/screens/BrowseScreen';
import MyTasksScreen from '@/screens/MyTasksScreen';
import PostScreen from '@/screens/PostScreen';
import WalletScreen from '@/screens/WalletScreen';
import MeScreen from '@/screens/MeScreen';
import NotificationsScreen from '@/screens/NotificationsScreen';
import NotFoundScreen from '@/screens/NotFoundScreen';

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      {
        element: <ScreenFrame />,
        errorElement: <ScreenError />,
        children: [
          { index: true, element: <BrowseScreen />, handle: { title: 'Tasks near you' } },
          { path: 'my-tasks', element: <MyTasksScreen />, handle: { title: 'My tasks' } },
          { path: 'post', element: <PostScreen />, handle: { title: 'Post a task' } },
          { path: 'wallet', element: <WalletScreen />, handle: { title: 'Wallet' } },
          { path: 'me', element: <MeScreen />, handle: { title: 'Me' } },
          {
            path: 'notifications',
            element: <NotificationsScreen />,
            handle: { title: 'Notifications' },
          },
          { path: '*', element: <NotFoundScreen />, handle: { title: 'Page not found' } },
        ],
      },
    ],
  },
];
