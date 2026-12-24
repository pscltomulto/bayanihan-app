import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  ChevronRight,
  CircleHelp,
  Download,
  FileText,
  Gauge,
  Languages,
  LogOut,
  MonitorSmartphone,
  Sparkles,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiError } from '@/api/errors';
import { meQuery } from '@/auth/session';
import { Alert } from '@/components/forms/FormAlert';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { ScreenTitle } from '@/components/shell/ScreenTitle';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useInstall } from '@/pwa/useInstall';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { points } from '@/tasks/format';
import { walletQuery } from '@/wallet/queries';
import { ClosingSheet } from './me/ClosingSheet';
import { LanguageSheet } from './me/LanguageSheet';
import { band, MeHeader, StatusCard } from './me/MeCards';
import { SignOutDialog } from './me/SignOutDialog';

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mx-4 mb-4 lg:mx-6">
      <h2 id={id} className="m-0 mb-1.5 text-[0.8125rem] font-bold text-muted">
        {title}
      </h2>
      <ul className="m-0 list-none divide-y divide-line overflow-hidden rounded-card border border-line bg-card p-0">
        {children}
      </ul>
    </section>
  );
}

const rowClass =
  'flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-fg disabled:opacity-60';

type RowProps = {
  icon: LucideIcon;
  label: string;
  note?: string;
  value?: ReactNode;
  danger?: boolean;
  chevron?: boolean;
};

function RowBody({ icon: Icon, label, note, value, danger = false, chevron = true }: RowProps) {
  return (
    <>
      <Icon
        size={20}
        aria-hidden="true"
        className={cn('flex-none', danger ? 'text-bad-ink' : 'text-muted')}
      />
      <span className="min-w-0 flex-1">
        <span className={cn('block font-medium', danger && 'font-bold text-bad-ink')}>{label}</span>
        {note && <span className="block text-[0.8125rem] text-muted">{note}</span>}
      </span>
      {value !== undefined && (
        <span className="max-w-[45%] flex-none text-right text-[0.875rem] text-muted">{value}</span>
      )}
      {chevron && <ChevronRight size={18} aria-hidden="true" className="flex-none text-muted" />}
    </>
  );
}

function LinkRow({ to, ...body }: RowProps & { to: string }) {
  return (
    <li>
      <Link to={to} className={rowClass}>
        <RowBody {...body} />
      </Link>
    </li>
  );
}

function ButtonRow({
  onClick,
  disabled,
  ...body
}: RowProps & { onClick: () => void; disabled?: boolean }) {
  return (
    <li>
      <button type="button" onClick={onClick} disabled={disabled} className={rowClass}>
        <RowBody {...body} />
      </button>
    </li>
  );
}

type Open = 'language' | 'signOut' | 'closing' | null;

function MeHub() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'fil' ? 'fil' : 'en';
  const client = useQueryClient();
  const online = useOnlineStatus();
  const { state, open } = useInstall();
  const canInstall = state === 'prompt' || state === 'ios-steps';
  // Decision Q7: only what this visit loaded; nothing personal is written to the phone.
  const { data: me, dataUpdatedAt, error, refetch, isFetching } = useQuery(meQuery);
  const wallet = useQuery({ ...walletQuery, enabled: !!me });
  const [sheet, setSheet] = useState<Open>(null);
  const opener = (name: Exclude<Open, null>) => (next: boolean) => setSheet(next ? name : null);

  const limited = isApiError(error) && error.status === 429 ? error : null;
  const [refusal, setRefusal] = useState<ReturnType<typeof deadlineIn> | null>(null);
  if (limited && refusal === null) setRefusal(deadlineIn(limited.retryAfter ?? 60));
  if (!limited && refusal !== null && !isFetching) setRefusal(null);
  const wait = useCountdown(refusal);
  useEffect(() => {
    if (refusal && wait === 0) void refetch();
  }, [refusal, wait, refetch]);

  if (!me) {
    if (limited) {
      return (
        <StateBlock
          icon={<UserRound size={28} aria-hidden="true" />}
          tone="warn"
          title={t('meHub.tooMany')}
        >
          <p className={stateText}>
            <Trans
              i18nKey="meHub.tooManyEmpty"
              components={{ time: <span className="tabular-nums">{formatCountdown(wait)}</span> }}
            />
          </p>
        </StateBlock>
      );
    }
    if (error && online) {
      return (
        <StateBlock
          icon={<UserRound size={28} aria-hidden="true" />}
          tone="bad"
          title={t('meHub.errorTitle')}
        >
          <p className={stateText}>{t('meHub.errorText')}</p>
          <button type="button" className={stateButton} onClick={() => void refetch()}>
            {t('common.tryAgain')}
          </button>
        </StateBlock>
      );
    }
    return <OfflineBanner lead={t('offline.lead')} message={t('me.needsConnection')} />;
  }

  const standing = me.stats.standing;
  return (
    <>
      <OfflineBanner
        lead={t('offline.lead')}
        message={t('meHub.offline', { time: clock(dataUpdatedAt) })}
      />
      {limited && wait > 0 && (
        <Alert tone="warn" className="mx-4 mb-3 lg:mx-6">
          <strong>{t('meHub.tooMany')}</strong>{' '}
          <Trans
            i18nKey="meHub.tooManyRetry"
            values={{ time: clock(dataUpdatedAt) }}
            components={{ time: <span className="tabular-nums">{formatCountdown(wait)}</span> }}
          />
        </Alert>
      )}
      <MeHeader me={me} />
      <StatusCard me={me} />
      <Group id="me-you" title={t('meHub.you')}>
        <LinkRow
          to="/me/edit"
          icon={UserRound}
          label={t('meHub.profile')}
          value={t('meHub.edit')}
        />
        <LinkRow
          to="/me/edit#skills"
          icon={Sparkles}
          label={t('meHub.skills')}
          value={me.skills.length > 0 ? me.skills.length : t('meHub.skillsNone')}
        />
        <LinkRow
          to="/me/standing"
          icon={Gauge}
          label={t('meHub.standing')}
          note={t('meHub.onlyYouThis')}
          value={t('meHub.standingValue', { value: standing, band: t(`me.${band(standing)}`) })}
        />
      </Group>
      <Group id="me-app" title={t('meHub.app')}>
        <LinkRow
          to="/wallet"
          icon={Wallet}
          label={t('meHub.wallet')}
          value={
            wallet.data ? t('meHub.points', { points: points(wallet.data.available) }) : undefined
          }
        />
        <LinkRow
          to="/me/notifications"
          icon={Bell}
          label={t('meHub.notifications')}
          value={t('meHub.comingSoon')}
        />
        <ButtonRow
          icon={Languages}
          label={t('meHub.language')}
          note={online ? undefined : t('meHub.needsConnection')}
          value={<span lang={language}>{t(`language.${language}`)}</span>}
          disabled={!online}
          onClick={() => setSheet('language')}
        />
        {canInstall && <ButtonRow icon={Download} label={t('me.installApp')} onClick={open} />}
      </Group>
      <Group id="me-account" title={t('meHub.account')}>
        <LinkRow to="/me/devices" icon={MonitorSmartphone} label={t('meHub.devices')} />
        <LinkRow to="/me/help" icon={CircleHelp} label={t('meHub.help')} />
        <LinkRow to="/terms" icon={FileText} label={t('meHub.legal')} />
        <ButtonRow
          icon={LogOut}
          label={t('meHub.signOut')}
          danger
          chevron={false}
          disabled={!online}
          onClick={() => setSheet('signOut')}
        />
      </Group>
      <div className="mx-4 mb-6 grid justify-items-center gap-1 lg:mx-6">
        <button
          type="button"
          onClick={() => setSheet('closing')}
          className="min-h-11 px-3 text-[0.875rem] font-semibold text-muted underline underline-offset-2"
        >
          {t('meHub.close')}
        </button>
        <p className="m-0 text-center text-[0.75rem] wrap-anywhere text-muted">
          {t('meHub.version', { build: import.meta.env.VITE_BUILD_ID })}
        </p>
      </div>
      <LanguageSheet me={me} open={sheet === 'language'} onOpenChange={opener('language')} />
      <SignOutDialog open={sheet === 'signOut'} onOpenChange={opener('signOut')} client={client} />
      <ClosingSheet open={sheet === 'closing'} onOpenChange={opener('closing')} />
    </>
  );
}

export default function MeScreen() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto w-full max-w-[600px] lg:max-w-[720px] lg:px-2">
      <ScreenTitle title={t('shell.titles.me')} />
      <MeHub />
    </div>
  );
}
