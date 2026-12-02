import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, ScrollRestoration } from 'react-router';
import { BrandMark } from '@/components/shell/BrandMark';
import { useFocusHeadingOnNavigation } from '@/components/shell/useScreen';
import { LanguageToggle } from '@/screens/auth/LanguageToggle';

export function AuthLayout() {
  const mainRef = useRef<HTMLElement>(null);
  useFocusHeadingOnNavigation(mainRef);
  const { t } = useTranslation();

  return (
    <div className="min-h-dvh bg-bg text-fg lg:grid lg:grid-cols-2">
      <div
        aria-hidden="true"
        className="sticky top-0 hidden h-dvh flex-col justify-center bg-[#0F766E] p-16 text-[#FFFFFF] lg:flex"
      >
        <BrandMark inverted width="96" height="96" className="rounded-[21px]" />
        <p className="mt-6 mb-2 text-[2.25rem] leading-[1.15] font-bold tracking-[-0.02em]">
          {t('welcome.title')}
        </p>
        <p className="m-0 text-[1.125rem] text-[#FFFFFF]/90">{t('welcome.subtitle')}</p>
      </div>
      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="hidden justify-end px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 lg:flex">
          <LanguageToggle />
        </header>
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="flex flex-1 flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] focus:outline-none"
        >
          <Outlet />
        </main>
      </div>
      <ScrollRestoration />
    </div>
  );
}
