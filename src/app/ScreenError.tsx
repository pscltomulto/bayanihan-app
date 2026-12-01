import { Link } from 'react-router';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { ScreenTitle } from '@/components/shell/ScreenTitle';

export function ScreenError() {
  return (
    <>
      <ScreenTitle title="Something went wrong" />
      <OfflineBanner />
      <div className="px-4 pt-2 lg:px-6">
        <p className="m-0 text-muted">This screen could not be shown. Try again in a moment.</p>
        <Link
          to="/"
          className="mt-3 inline-flex min-h-11 items-center font-semibold text-pri underline underline-offset-4"
        >
          Back to Browse
        </Link>
      </div>
    </>
  );
}
