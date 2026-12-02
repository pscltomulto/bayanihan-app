import type { ReactNode } from 'react';
import { WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';

export function OfflineBanner({
  lead = 'You are offline.',
  message = 'Anything that needs a connection will say so.',
  className = 'mx-4 lg:mx-6',
}: {
  lead?: ReactNode;
  message?: ReactNode;
  className?: string;
}) {
  const online = useOnlineStatus();

  return (
    <div role="status">
      {!online && (
        <p
          className={cn(
            'mt-0 mb-3 flex items-start gap-2.5 rounded-card bg-fg px-3 py-2.5 text-[0.875rem] leading-[1.4] text-bg',
            className,
          )}
        >
          <WifiOff size={18} aria-hidden="true" className="mt-px flex-none" />
          <span>
            <strong>{lead}</strong> {message}
          </span>
        </p>
      )}
    </div>
  );
}
