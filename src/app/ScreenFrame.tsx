import { useTranslation } from 'react-i18next';
import { Outlet, useMatches } from 'react-router';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { ScreenTitle } from '@/components/shell/ScreenTitle';
import { useScreenTitle } from '@/components/shell/useScreen';
import type { Resources } from '@/i18n/en';

// ownOfflineBanner: the screen says itself what still works offline (Me shows the time of its data).
// sub: a screen opened from another (a task); it draws its own bar with Back, and the tabs step aside.
// ownTitle: the screen draws the title itself, inside its own column (Me, centred at desktop width).
export type ScreenHandle = {
  title: keyof Resources['shell']['titles'];
  ownOfflineBanner?: boolean;
  sub?: boolean;
  ownTitle?: boolean;
};

export function isScreenHandle(handle: unknown): handle is ScreenHandle {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    'title' in handle &&
    typeof handle.title === 'string'
  );
}

export function ScreenFrame() {
  const { t } = useTranslation();
  const handle = useMatches().at(-1)?.handle;
  const title = isScreenHandle(handle) ? t(`shell.titles.${handle.title}`) : 'Bayanihan';
  const ownBanner = isScreenHandle(handle) && handle.ownOfflineBanner === true;
  const sub = isScreenHandle(handle) && handle.sub === true;
  const ownTitle = isScreenHandle(handle) && handle.ownTitle === true;
  useScreenTitle(title);

  return (
    <>
      {!sub && !ownTitle && <ScreenTitle title={title} />}
      {!ownBanner && <OfflineBanner />}
      <Outlet />
    </>
  );
}
