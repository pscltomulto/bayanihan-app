import { useQueryClient } from '@tanstack/react-query';
import { LogOut, Smartphone, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { signInTime } from '@/auth/keep';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { clock } from '@/lib/format';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { weekdayDate } from '@/tasks/format';
import { SignOutDialog } from './SignOutDialog';

const browsers: [RegExp, string][] = [
  [/SamsungBrowser/, 'Samsung Internet'],
  [/Edg\//, 'Edge'],
  [/Firefox|FxiOS/, 'Firefox'],
  [/Chrome|CriOS/, 'Chrome'],
  [/Safari/, 'Safari'],
];
const systems: [RegExp, string][] = [
  [/Android/, 'Android'],
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

// The API keeps no list of sessions (gap), so this phone is described from its own browser.
function thisDevice(agent: string) {
  const browser = browsers.find(([test]) => test.test(agent))?.[1];
  const system = systems.find(([test]) => test.test(agent))?.[1];
  return browser && system ? { browser, system } : null;
}

const card = 'rounded-card border border-line bg-card p-3';
const groupTitle = 'm-0 mb-1.5 px-1 text-[0.8125rem] font-bold text-muted';
const outline =
  'mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-line bg-card px-4 text-[0.9375rem] font-bold text-fg disabled:opacity-50';

export default function DevicesScreen() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const [dialog, setDialog] = useState<'here' | 'everywhere' | null>(null);
  const hereId = useId();
  const othersId = useId();
  const device = thisDevice(navigator.userAgent);
  const since = signInTime();

  return (
    <div className="mx-auto w-full max-w-[600px] lg:max-w-[720px] lg:px-2">
      <SubBar title={t('meHub.devices')} fallback="/me" />
      <OfflineBanner lead={t('offline.lead')} message={t('devices.offline')} />
      <div className="grid gap-5 px-4 pb-6 lg:px-6">
        <section aria-labelledby={hereId}>
          <h2 id={hereId} className={groupTitle}>
            {t('devices.thisPhone')}
          </h2>
          <div className={card}>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-9 flex-none place-items-center rounded-full bg-pri-soft text-pri-ink">
                <Smartphone size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-bold">
                  {device ? t('devices.device', device) : t('devices.unknownDevice')}
                </span>
                {since && (
                  <span className="block text-[0.875rem] text-muted">
                    {t('devices.signedInAt', {
                      when: `${weekdayDate(since)}, ${clock(since)}`,
                    })}
                  </span>
                )}
              </span>
            </div>
            <button
              type="button"
              disabled={!online}
              onClick={() => setDialog('here')}
              className={outline}
            >
              <LogOut size={18} aria-hidden="true" />
              {t('devices.signOutHere')}
            </button>
          </div>
        </section>
        <section aria-labelledby={othersId}>
          <h2 id={othersId} className={groupTitle}>
            {t('devices.others')}
          </h2>
          <div className={card}>
            <p className="m-0 flex items-start gap-2 text-[0.9375rem]">
              <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 flex-none text-muted" />
              {t('devices.othersText')}
            </p>
            <button
              type="button"
              disabled={!online}
              onClick={() => setDialog('everywhere')}
              className="mt-3 flex min-h-12 w-full items-center justify-center rounded-control bg-bad px-4 text-[0.9375rem] font-bold text-bad-fg disabled:opacity-50"
            >
              {t('devices.everywhere')}
            </button>
          </div>
        </section>
      </div>
      <SignOutDialog
        open={dialog === 'here'}
        onOpenChange={(open) => !open && setDialog(null)}
        client={client}
      />
      <SignOutDialog
        everywhere
        open={dialog === 'everywhere'}
        onOpenChange={(open) => !open && setDialog(null)}
        client={client}
      />
    </div>
  );
}
