import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronRight, CircleAlert, Clock, Wallet as WalletIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton, secondaryButton } from '@/screens/auth/AuthScreen';
import type { Wallet } from '@/tasks/types';
import { accountsQuery, historyQuery, walletQuery } from '@/wallet/queries';
import { CashInCards } from './wallet/CashInCards';
import {
  BalanceCard,
  HistoryItem,
  Notice,
  WalletSkeleton,
  nextManilaDay,
  noticeAction,
  weekdayDay,
} from './wallet/parts';

function Gate({ wallet }: { wallet: Wallet }) {
  const { t } = useTranslation();
  const reason = wallet.cash_out.blocked_reason;
  if (!reason || reason === 'payments_not_live' || reason === 'suspended') return null;
  const links: Partial<Record<typeof reason, string>> = {
    tier_too_low: '/verify',
    reverify_required: '/verify',
    no_payout_account: '/wallet/accounts/new',
  };
  const to = links[reason];
  return (
    <Notice
      tone="warn"
      title={t(`wallet.gate.${reason}.title`)}
      action={
        to && (
          <Link to={to} className={noticeAction}>
            {t(`wallet.gate.${reason}.action`)}
          </Link>
        )
      }
    >
      <p className="m-0">
        {t(`wallet.gate.${reason}.body`, { when: weekdayDay(nextManilaDay()) })}
      </p>
    </Notice>
  );
}

function Actions({ wallet, online }: { wallet: Wallet; online: boolean }) {
  const { t } = useTranslation();
  if (!wallet.payments_live || wallet.cash_in.blocked_reason === 'payments_not_live') {
    return (
      <Notice
        title={t('wallet.notLiveTitle')}
        icon={<Clock size={18} aria-hidden="true" className="mt-0.5 flex-none" />}
      >
        <p className="m-0">{t('wallet.notLive')}</p>
      </Notice>
    );
  }
  const off = 'pointer-events-none opacity-50';
  return (
    <div className="grid grid-cols-2 gap-2">
      <Link
        to="/wallet/add"
        aria-disabled={!online || undefined}
        tabIndex={online ? undefined : -1}
        className={cn(primaryButton, 'mt-0', !online && off)}
      >
        {t('wallet.add')}
      </Link>
      <Link
        to="/wallet/cash-out"
        aria-disabled={!online || undefined}
        tabIndex={online ? undefined : -1}
        className={cn(secondaryButton, 'mt-0', !online && off)}
      >
        {t('wallet.cashOut')}
      </Link>
    </div>
  );
}

function TooMany({ seconds }: { seconds: number }) {
  const refusal = useMemo(() => deadlineIn(seconds), [seconds]);
  const left = useCountdown(refusal);
  if (left <= 0) return null;
  return (
    <p
      role="status"
      className="m-0 rounded-card bg-warn-soft px-3 py-2.5 text-[0.875rem] text-warn-ink"
    >
      <Trans
        i18nKey="wallet.tooMany"
        components={{
          time: <span className="font-semibold tabular-nums">{formatCountdown(left)}</span>,
        }}
      />
    </p>
  );
}

export default function WalletScreen() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const online = useOnlineStatus();
  const wallet = useQuery(walletQuery);
  const history = useInfiniteQuery(historyQuery);
  const accounts = useQuery(accountsQuery);

  const add = Number(params.get('add'));
  if (params.has('add') && Number.isInteger(add) && add > 0 && add <= 1_000_000) {
    return <Navigate to={`/wallet/add?amount=${add}`} replace />;
  }

  if (!wallet.data) {
    if (wallet.isPending) {
      return (
        <>
          <OfflineBanner className="mx-4 mb-3 lg:mx-6" lead={t('offline.lead')} />
          {online && <WalletSkeleton label={t('wallet.loading')} />}
        </>
      );
    }
    return (
      <StateBlock
        icon={<CircleAlert size={28} aria-hidden="true" />}
        tone="bad"
        title={t('wallet.errorTitle')}
      >
        <p className={stateText}>{t('wallet.error')}</p>
        <button type="button" onClick={() => void wallet.refetch()} className={stateButton}>
          {t('common.tryAgain')}
        </button>
      </StateBlock>
    );
  }

  const data = wallet.data;
  const rows = history.data?.pages.flatMap((page) => page.data) ?? [];
  const suspended = data.cash_in.blocked_reason === 'suspended';
  const refused = isApiError(wallet.error, 'TOO_MANY_REQUESTS') ? wallet.error : null;

  return (
    <div className="mx-auto grid w-full max-w-[600px] grid-cols-[minmax(0,1fr)] gap-3 px-4 pb-6 lg:mx-0 lg:px-6">
      <OfflineBanner
        className="m-0"
        lead={t('offline.lead')}
        message={t('wallet.offline', {
          time: `${weekdayDay(wallet.dataUpdatedAt)}, ${clock(wallet.dataUpdatedAt)}`,
        })}
      />
      {refused && <TooMany seconds={refused.retryAfter ?? 60} />}
      <CashInCards wallet={data} />
      <BalanceCard wallet={data} />
      <Actions wallet={data} online={online} />
      {suspended ? (
        <Notice tone="bad" title={t('wallet.suspendedTitle')}>
          <p className="m-0">{t('wallet.suspended')}</p>
        </Notice>
      ) : (
        <Gate wallet={data} />
      )}
      <section aria-labelledby="recent">
        <div className="flex min-h-11 items-center justify-between">
          <h2 id="recent" className="m-0 text-section">
            {t('wallet.history')}
          </h2>
          {rows.length > 0 && (
            <Link
              to="/wallet/history"
              className="inline-flex min-h-11 items-center font-bold text-pri-ink"
            >
              {t('wallet.seeAll')}
            </Link>
          )}
        </div>
        {history.isPending ? (
          <span aria-hidden="true" className="block h-16 rounded-card bg-soft" />
        ) : rows.length === 0 && history.isSuccess ? (
          <StateBlock
            icon={<WalletIcon size={28} aria-hidden="true" />}
            tone="neutral"
            title={t('wallet.emptyTitle')}
            className="py-4"
          >
            <p className={stateText}>{t('wallet.empty')}</p>
          </StateBlock>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.slice(0, 3).map((row) => (
              <HistoryItem key={row.group_ulid} row={row} />
            ))}
          </ul>
        )}
      </section>
      <Link
        to="/wallet/accounts"
        className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-card px-3 font-semibold text-fg"
      >
        <span className="flex-1">{t('wallet.accounts')}</span>
        {accounts.data && <span className="text-muted tabular-nums">{accounts.data.length}</span>}
        <ChevronRight size={18} aria-hidden="true" className="text-muted" />
      </Link>
    </div>
  );
}
