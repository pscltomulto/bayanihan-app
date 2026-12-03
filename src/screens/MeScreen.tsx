import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { meQuery } from '@/auth/session';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { clock } from '@/lib/format';
import { useInstall } from '@/pwa/useInstall';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { MeHeader, StatusCard } from './me/MeCards';

function Skeleton() {
  return (
    <div data-testid="me-skeleton" aria-hidden="true" className="mx-4 lg:mx-6">
      <div className="mb-3 flex items-center gap-3">
        <span className="size-12 rounded-full bg-soft" />
        <div className="grid flex-1 gap-2">
          <span className="h-3 w-2/3 rounded-full bg-soft" />
          <span className="h-3 w-1/2 rounded-full bg-soft" />
        </div>
      </div>
      <div className="h-24 rounded-card border border-line bg-card" />
    </div>
  );
}

export default function MeScreen() {
  const { t } = useTranslation();
  const { state, open } = useInstall();
  const canInstall = state === 'prompt' || state === 'ios-steps';
  const online = useOnlineStatus();
  // Decision Q7: only what this visit loaded; nothing personal is written to the phone.
  const { data: me, dataUpdatedAt } = useQuery(meQuery);

  return (
    <div className="lg:max-w-[640px]">
      <OfflineBanner
        lead={t('offline.lead')}
        message={me ? t('me.offline', { time: clock(dataUpdatedAt) }) : t('me.needsConnection')}
      />
      {me ? (
        <>
          <MeHeader me={me} />
          <StatusCard me={me} />
        </>
      ) : (
        online && <Skeleton />
      )}
      {canInstall && (
        <ul className="mx-4 mt-4 mb-3 list-none overflow-hidden rounded-card border border-line bg-card p-0 lg:mx-6">
          <li>
            <button
              type="button"
              onClick={open}
              className="flex min-h-14 w-full items-center gap-3 px-3 text-left text-fg"
            >
              <Download size={20} aria-hidden="true" className="flex-none text-muted" />
              <span className="flex-1 font-medium">{t('me.installApp')}</span>
              <ChevronRight size={18} aria-hidden="true" className="flex-none text-muted" />
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
