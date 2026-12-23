import { useTranslation } from 'react-i18next';
import { useParams, type RouteObject } from 'react-router';
import { AuthRoot } from '@/auth/AuthRoot';
import { RequireAuth, RequireConsentPending, RequireGuest } from '@/auth/guards';
import { VerifyFlow } from '@/screens/verify/flow';
import { AppShell } from './AppShell';
import { AuthLayout } from './AuthLayout';
import { ScreenError } from './ScreenError';
import { ScreenFrame, type ScreenHandle } from './ScreenFrame';
import { SubBar } from '@/components/shell/SubBar';

const ulidPattern = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

// An address that cannot name a task or person is not found here, and never reaches the API.
async function ulidOnly(screen: Promise<{ default: () => React.ReactNode }>) {
  const [{ default: Screen }, { default: NotFoundScreen }] = await Promise.all([
    screen,
    import('@/screens/NotFoundScreen'),
  ]);
  return function UlidScreen() {
    const { t } = useTranslation();
    return ulidPattern.test(useParams().ulid ?? '') ? (
      <Screen />
    ) : (
      <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
        <SubBar title={t('shell.titles.notFound')} />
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
                    handle: { title: 'browse', ownOfflineBanner: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'tasks/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/task/TaskScreen')),
                    },
                    handle: {
                      title: 'task',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'tasks/:ulid/apply',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/task/ApplyScreen')),
                    },
                    handle: {
                      title: 'apply',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'tasks/:ulid/chat',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/chat/ChatScreen')),
                    },
                    handle: {
                      title: 'chat',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'tasks/:ulid/proof',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/task/ProofScreen')),
                    },
                    handle: {
                      title: 'proof',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'tasks/:ulid/problem',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/trust/ProblemScreen')),
                    },
                    handle: {
                      title: 'problem',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'disputes/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/trust/DisputeScreen')),
                    },
                    handle: {
                      title: 'dispute',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'disputes/:ulid/respond',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/trust/RespondScreen')),
                    },
                    handle: {
                      title: 'respond',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'tasks/:ulid/applicants',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/applicants/ApplicantsScreen')),
                    },
                    handle: {
                      title: 'applicants',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'applications/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/application/ApplicationScreen')),
                    },
                    handle: {
                      title: 'application',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'users/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/user/UserScreen')),
                    },
                    handle: {
                      title: 'profile',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'my-tasks',
                    lazy: {
                      Component: async () => (await import('@/screens/MyTasksScreen')).default,
                    },
                    handle: { title: 'myTasks', ownOfflineBanner: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'post',
                    lazy: {
                      Component: async () => (await import('@/screens/post/PostScreen')).default,
                    },
                    handle: {
                      title: 'post',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet',
                    lazy: {
                      Component: async () => (await import('@/screens/WalletScreen')).default,
                    },
                    handle: { title: 'wallet', ownOfflineBanner: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet/history',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/HistoryScreen')).default,
                    },
                    handle: {
                      title: 'history',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet/add',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/AddPointsScreen')).default,
                    },
                    handle: {
                      title: 'addPoints',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet/accounts',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/PayoutAccountsScreen')).default,
                    },
                    handle: {
                      title: 'payoutAccounts',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet/accounts/new',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/AddPayoutAccountScreen')).default,
                    },
                    handle: { title: 'addPayoutAccount', sub: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet/cash-out',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/wallet/CashOutScreen')).default,
                    },
                    handle: { title: 'cashOut', sub: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet/cash-outs/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/wallet/CashOutStatusScreen')),
                    },
                    handle: {
                      title: 'cashOutStatus',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'wallet/cash-ins/:ulid',
                    lazy: {
                      Component: () => ulidOnly(import('@/screens/wallet/CashInStatusScreen')),
                    },
                    handle: {
                      title: 'cashIn',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'me',
                    lazy: { Component: async () => (await import('@/screens/MeScreen')).default },
                    handle: {
                      title: 'me',
                      ownOfflineBanner: true,
                      ownTitle: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: 'me/edit',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/me/EditProfileScreen')).default,
                    },
                    handle: { title: 'editProfile', sub: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'me/standing',
                    lazy: {
                      Component: async () => (await import('@/screens/me/StandingScreen')).default,
                    },
                    handle: { title: 'standing', sub: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'me/devices',
                    lazy: {
                      Component: async () => (await import('@/screens/me/DevicesScreen')).default,
                    },
                    handle: { title: 'devices', sub: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'me/notifications',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/me/PushSettingsScreen')).default,
                    },
                    handle: { title: 'pushSettings', sub: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'me/help',
                    lazy: {
                      Component: async () => (await import('@/screens/me/HelpScreen')).default,
                    },
                    handle: { title: 'help', sub: true } satisfies ScreenHandle,
                  },
                  {
                    path: 'notifications',
                    lazy: {
                      Component: async () =>
                        (await import('@/screens/notifications/NotificationsScreen')).default,
                    },
                    handle: {
                      title: 'notifications',
                      sub: true,
                      ownOfflineBanner: true,
                    } satisfies ScreenHandle,
                  },
                  {
                    path: '*',
                    lazy: {
                      Component: async () => (await import('@/screens/NotFoundScreen')).default,
                    },
                    handle: { title: 'notFound' } satisfies ScreenHandle,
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
