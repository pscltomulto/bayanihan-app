import { Outlet, useMatches } from 'react-router';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { ScreenTitle } from '@/components/shell/ScreenTitle';

type ScreenHandle = { title: string };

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

  return (
    <>
      <ScreenTitle title={title} />
      <OfflineBanner />
      <Outlet />
    </>
  );
}
