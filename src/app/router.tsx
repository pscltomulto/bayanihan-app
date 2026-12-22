import { useParams, type RouteObject } from 'react-router';
import { AuthRoot } from '@/auth/AuthRoot';
import { RequireAuth, RequireConsentPending, RequireGuest } from '@/auth/guards';
import { VerifyFlow } from '@/screens/verify/flow';
import { AppShell } from './AppShell';
import { AuthLayout } from './AuthLayout';
import { ScreenError } from './ScreenError';
import { ScreenFrame } from './ScreenFrame';
import { SubBar } from '@/components/shell/SubBar';

const ulidPattern = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

// An address that cannot name a task or person is not found here, and never reaches the API.
async function ulidOnly(screen: Promise<{ default: () => React.ReactNode }>) {
  const [{ default: Screen }, { default: NotFoundScreen }] = await Promise.all([
    screen,
    import('@/screens/NotFoundScreen'),
  ]);
  return function UlidScreen() {
    return ulidPattern.test(useParams().ulid ?? '') ? (
      <Screen />
    ) : (
      <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
        <SubBar title="Page not found" />
        <NotFoundScreen />
      </div>
    );
  };
}

export const routes: RouteObject[] = [
  {
    element: <AuthRoot />,
    children: [
      {
        element: <AuthLayout />,
        children: ['terms', 'privacy'].map((path) => ({
          path,
          lazy: {
            Component: async () => (await import('@/screens/auth/LegalScreen')).default,
          },
        })),
      },
      {
        element: <RequireGuest />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              {
                path: 'welcome',
                lazy: {
                  Component: async () => (await import('@/screens/auth/WelcomeScreen')).default,
                },
              },
              {
                path: 'sign-in',
                lazy: {
                  Component: async () => (await import('@/screens/auth/PhoneScreen')).default,
                },
              },
              {
                path: 'sign-in/code',
                lazy: {
                  Component: async () => (await import('@/screens/auth/CodeScreen')).default,
                },
              },
            ],
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              {
                element: <RequireConsentPending />,
                children: [
                  {
                    path: 'start',
                    lazy: {
                      Component: async () => (await import('@/screens/auth/StartScreen')).default,
                    },
                  },
                ],
              },
              {
                path: 'profile',
                lazy: {
                  Component: async () => (await import('@/screens/profile/ProfileScreen')).default,
                },
              },
              {
                path: 'profile/done',
                lazy: {
                  Component: async () => (await import('@/screens/profile/Tier1Screen')).default,
                },
              },
              {
                path: 'tiers',
                lazy: {
                  Component: async () => (await import('@/screens/me/TiersScreen')).default,
                },
              },
              {
                path: 'verify/status',
                lazy: {
                  Component: async () => (await import('@/screens/verify/StatusScreen')).default,
                },
              },
              {
                path: 'verify',
                element: <VerifyFlow />,
                children: [
                  {
                    index: true,
                    lazy: {
                      Component: async () => (await import('@/screens/verify/IntroScreen')).default,
                    },
                  },
                  {
                    path: 'photos',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/verify/PhotosScreen')).default,
                    },
                  },
                  {
                    path: 'camera/:shot',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/verify/CameraScreen')).default,
                    },
                  },
                  {
                    path: 'send',
                    lazy: {
                      Component: async () => (await import('@/screens/verify/SendScreen')).default,
                    },
                  },
                ],
              },
              {
                path: 'first-run',
                lazy: {
                  Component: async () => (await import('@/screens/auth/FirstRunScreen')).default,
                },
              },
            ],
          },
          {
            element: <AppShell />,
            children: [
              {
                id: 'screens',
                element: <ScreenFrame />,
                errorElement: <ScreenError />,
                children: [
                  {
                    index: true,
                    lazy: {
                      Component: async () => (await import('@/screens/BrowseScreen')).default,
                    },
                    handle: { title: 'Tasks near you', ownOfflineBanner: true },
                  },
                  {
                    path: 'tasks/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/task/TaskScreen')),
                    },
                    handle: { title: 'Task', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'tasks/:ulid/apply',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/task/ApplyScreen')),
                    },
                    handle: { title: 'Apply', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'tasks/:ulid/chat',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/chat/ChatScreen')),
                    },
                    handle: { title: 'Chat', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'tasks/:ulid/proof',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/task/ProofScreen')),
                    },
                    handle: { title: 'Send photos of the work', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'tasks/:ulid/problem',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/trust/ProblemScreen')),
                    },
                    handle: { title: 'Report a problem', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'disputes/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/trust/DisputeScreen')),
                    },
                    handle: { title: 'Problem review', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'disputes/:ulid/respond',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/trust/RespondScreen')),
                    },
                    handle: { title: 'Give your side', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'tasks/:ulid/applicants',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/applicants/ApplicantsScreen')),
                    },
                    handle: { title: 'Your task', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'applications/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/application/ApplicationScreen')),
                    },
                    handle: { title: 'Your application', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'users/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/user/UserScreen')),
                    },
                    handle: { title: 'Profile', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'my-tasks',
                    lazy: {
                      Component: async () => (await import('@/screens/MyTasksScreen')).default,
                    },
                    handle: { title: 'My tasks', ownOfflineBanner: true },
                  },
                  {
                    path: 'post',
                    lazy: {
                      Component: async () => (await import('@/screens/post/PostScreen')).default,
                    },
                    handle: { title: 'Post a task', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'wallet',
                    lazy: {
                      Component: async () => (await import('@/screens/WalletScreen')).default,
                    },
                    handle: { title: 'Wallet', ownOfflineBanner: true },
                  },
                  {
                    path: 'wallet/history',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/HistoryScreen')).default,
                    },
                    handle: { title: 'History', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'wallet/add',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/AddPointsScreen')).default,
                    },
                    handle: { title: 'Add points', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'wallet/accounts',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/PayoutAccountsScreen')).default,
                    },
                    handle: { title: 'Payout accounts', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'wallet/accounts/new',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/AddPayoutAccountScreen')).default,
                    },
                    handle: { title: 'Add payout account', sub: true },
                  },
                  {
                    path: 'wallet/cash-out',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/CashOutScreen')).default,
                    },
                    handle: { title: 'Cash out', sub: true },
                  },
                  {
                    path: 'wallet/cash-outs/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/wallet/CashOutStatusScreen')),
                    },
                    handle: { title: 'Cash-out', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'wallet/cash-ins/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/wallet/CashInStatusScreen')),
                    },
                    handle: { title: 'Adding points', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: 'me',
                    lazy: { Component: async () => (await import('@/screens/MeScreen')).default },
                    handle: { title: 'Me', ownOfflineBanner: true },
                  },
                  {
                    path: 'me/edit',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/me/EditProfileScreen')).default,
                    },
                    handle: { title: 'Edit profile', sub: true },
                  },
                  {
                    path: 'me/standing',
                    lazy: {
                      Component: async () => (await import('@/screens/me/StandingScreen')).default,
                    },
                    handle: { title: 'Standing', sub: true },
                  },
                  {
                    path: 'me/devices',
                    lazy: {
                      Component: async () => (await import('@/screens/me/DevicesScreen')).default,
                    },
                    handle: { title: 'Signed-in devices', sub: true },
                  },
                  {
                    path: 'me/notifications',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/me/PushSettingsScreen')).default,
                    },
                    handle: { title: 'Notifications', sub: true },
                  },
                  {
                    path: 'me/help',
                    lazy: {
                      Component: async () => (await import('@/screens/me/HelpScreen')).default,
                    },
                    handle: { title: 'Help and safety', sub: true },
                  },
                  {
                    path: 'notifications',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/notifications/NotificationsScreen')).default,
                    },
                    handle: { title: 'Notifications', sub: true, ownOfflineBanner: true },
                  },
                  {
                    path: '*',
                    lazy: {
                      Component: async () => (await import('@/screens/NotFoundScreen')).default,
                    },
                    handle: { title: 'Page not found' },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];
