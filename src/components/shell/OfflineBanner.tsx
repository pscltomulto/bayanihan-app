import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';

export function OfflineBanner() {
  const online = useOnlineStatus();

  return (
    <div role="status">
      {!online && (
        <p className="mx-4 mt-0 mb-3 flex items-start gap-2.5 rounded-card bg-fg px-3 py-2.5 text-[0.875rem] leading-[1.4] text-bg lg:mx-6">
          <WifiOff size={18} aria-hidden="true" className="mt-px flex-none" />
          <span>
            <strong>You are offline.</strong> Anything that needs a connection will say so.
          </span>
        </p>
      )}
    </div>
  );
}
