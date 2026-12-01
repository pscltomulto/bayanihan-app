import { Outlet, ScrollRestoration, useMatches } from 'react-router';
import { AppBar } from '@/components/shell/AppBar';
import { NavRail } from '@/components/shell/NavRail';
import { TabBar } from '@/components/shell/TabBar';
import { useScreen } from '@/components/shell/useScreen';

type ScreenHandle = { title: string };

function isScreenHandle(handle: unknown): handle is ScreenHandle {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    'title' in handle &&
    typeof handle.title === 'string'
  );
}

export function AppShell() {
  const handle = useMatches().at(-1)?.handle;
  const title = isScreenHandle(handle) ? handle.title : 'Bayanihan';
  const headingRef = useScreen(title);

  return (
    <div className="min-h-dvh bg-bg text-fg lg:flex">
      <a
        href="#main"
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-control bg-card px-4 py-3 font-semibold text-fg shadow-soft focus:translate-y-[env(safe-area-inset-top)]"
      >
        Skip to main content
      </a>
      <NavRail />
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:pl-0">
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[600px] flex-1 focus:outline-none lg:max-w-none"
        >
          <AppBar title={title} headingRef={headingRef} />
          <Outlet />
        </main>
        <TabBar />
      </div>
      <ScrollRestoration />
    </div>
  );
}
