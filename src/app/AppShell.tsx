import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, ScrollRestoration, useMatches } from 'react-router';
import { meQuery, useMe } from '@/auth/session';
import { AppBar } from '@/components/shell/AppBar';
import { NavRail } from '@/components/shell/NavRail';
import { TabBar } from '@/components/shell/TabBar';
import { Toast } from '@/components/shell/Toast';
import { useFocusHeadingOnNavigation } from '@/components/shell/useScreen';
import { languageUnsynced, syncLanguageAfterSignIn } from '@/i18n';
import { PwaRoot } from '@/pwa/PwaRoot';
import { WelcomeBackSheet } from '@/components/WelcomeBackSheet';
import { isScreenHandle } from './ScreenFrame';

export function AppShell() {
  const mainRef = useRef<HTMLElement>(null);
  useFocusHeadingOnNavigation(mainRef);
  const { t } = useTranslation();
  const handle = useMatches().at(-1)?.handle;
  const sub = isScreenHandle(handle) && handle.sub === true;
  const client = useQueryClient();
  const me = useMe();
  useEffect(() => {
    if (me) void syncLanguageAfterSignIn(me, client).catch(() => undefined);
  }, [me, client]);
  useEffect(() => {
    const retry = () => {
      const current = client.getQueryData(meQuery.queryKey);
      if (current && languageUnsynced(current)) {
        void syncLanguageAfterSignIn(current, client).catch(() => undefined);
      }
    };
    window.addEventListener('focus', retry);
    window.addEventListener('online', retry);
    return () => {
      window.removeEventListener('focus', retry);
      window.removeEventListener('online', retry);
    };
  }, [client]);

  return (
    <div className="min-h-dvh bg-bg text-fg lg:flex">
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
        className="fixed top-[calc(0.5rem+env(safe-area-inset-top))] left-[calc(0.5rem+env(safe-area-inset-left))] z-50 rounded-control bg-card px-4 py-3 font-semibold text-fg shadow-soft not-focus:sr-only"
      >
        {t('shell.skip')}
      </a>
      <NavRail />
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <div className="relative mx-auto flex w-full max-w-[600px] flex-1 flex-col lg:max-w-none">
          {!sub && <AppBar />}
          <main
            id="main"
            ref={mainRef}
            tabIndex={-1}
            className="flex-1 pr-[env(safe-area-inset-right)] pb-(--update-prompt-space,0px) focus:outline-none max-lg:pl-[env(safe-area-inset-left)]"
          >
            <Outlet />
          </main>
        </div>
        <div className="sticky bottom-0 z-10">
          <PwaRoot />
          {!sub && <TabBar />}
        </div>
      </div>
      <Toast />
      <WelcomeBackSheet />
      <ScrollRestoration />
    </div>
  );
}
