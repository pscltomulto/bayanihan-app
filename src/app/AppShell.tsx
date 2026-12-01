import { useRef } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';
import { AppBar } from '@/components/shell/AppBar';
import { NavRail } from '@/components/shell/NavRail';
import { TabBar } from '@/components/shell/TabBar';
import { useFocusHeadingOnNavigation } from '@/components/shell/useScreen';

export function AppShell() {
  const mainRef = useRef<HTMLElement>(null);
  useFocusHeadingOnNavigation(mainRef);

  return (
    <div className="min-h-dvh bg-bg text-fg lg:flex">
      <a
        href="#main"
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-control bg-card px-4 py-3 font-semibold text-fg shadow-soft focus:translate-y-[env(safe-area-inset-top)]"
      >
        Skip to main content
      </a>
      <NavRail />
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <div className="relative mx-auto flex w-full max-w-[600px] flex-1 flex-col lg:max-w-none">
          <AppBar />
          <main
            id="main"
            ref={mainRef}
            tabIndex={-1}
            className="flex-1 pr-[env(safe-area-inset-right)] focus:outline-none max-lg:pl-[env(safe-area-inset-left)]"
          >
            <Outlet />
          </main>
        </div>
        <TabBar />
      </div>
      <ScrollRestoration />
    </div>
  );
}
