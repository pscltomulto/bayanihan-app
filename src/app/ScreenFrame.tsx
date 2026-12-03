import { Outlet, useMatches } from 'react-router';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { ScreenTitle } from '@/components/shell/ScreenTitle';

// ownOfflineBanner: the screen says itself what still works offline (Me shows the time of its data).
type ScreenHandle = { title: string; ownOfflineBanner?: boolean };

function isScreenHandle(handle: unknown): handle is ScreenHandle {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    'title' in handle &&
    typeof handle.title === 'string'
  );
}

export function ScreenFrame() {
  const handle = useMatches().at(-1)?.handle;
  const title = isScreenHandle(handle) ? handle.title : 'Bayanihan';
  const ownBanner = isScreenHandle(handle) && handle.ownOfflineBanner === true;

  return (
    <>
      <ScreenTitle title={title} />
      {!ownBanner && <OfflineBanner />}
      <Outlet />
    </>
  );
}
