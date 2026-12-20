import type { TFunction } from 'i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Ellipsis, Plus, Wallet as WalletIcon } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { clock } from '@/lib/format';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { accountsQuery, walletQuery } from '@/wallet/queries';
import type { PayoutAccount } from '@/wallet/types';
import { card, weekdayDayTime } from './parts';

export function accountName(t: TFunction, account: PayoutAccount) {
  return t('payout.name', {
    channel: t(`payout.channel.${account.channel}`),
    masked: account.account_number_masked,
  });
}

const maxAccounts = 3;
const sheetButton =
  'flex min-h-12 w-full items-center rounded-control px-3 text-left text-[0.9375rem] font-semibold text-fg';

function Row({
  account,
  locked,
  now,
  onMore,
}: {
  account: PayoutAccount;
  locked: boolean;
  now: number;
  onMore: (account: PayoutAccount, button: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation();
  const name = accountName(t, account);
  const cooling = Date.parse(account.usable_from) > now;
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold tabular-nums">
          {name}
          {account.is_default && (
            <span className="rounded-full bg-pri-soft px-2 py-0.5 text-[0.75rem] font-bold text-pri-ink">
              {t('payout.default')}
            </span>
          )}
        </span>
        {cooling && (
          <span className="block text-[0.8125rem] text-warn-ink">
            {t('payout.usableFrom', { when: weekdayDayTime(account.usable_from) })}
          </span>
        )}
      </span>
      {!locked && (
        <button
          type="button"
          aria-label={t('payout.more', { name })}
          aria-haspopup="dialog"
          onClick={(event) => onMore(account, event.currentTarget)}
          className="grid size-11 flex-none place-items-center rounded-full text-fg"
        >
          <Ellipsis size={20} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

export default function PayoutAccountsScreen() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const accounts = useQuery(accountsQuery);
  const wallet = useQuery(walletQuery);
  const [menu, setMenu] = useState<PayoutAccount | null>(null);
  const [removing, setRemoving] = useState<PayoutAccount | null>(null);
  const [gone, setGone] = useState(false);
  const [refused, setRefused] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [now] = useState(() => Date.now());
  const until = useMemo(() => (refused ? deadlineIn(refused) : null), [refused]);
  const wait = useCountdown(until);

  const locked = wallet.data?.cash_in.blocked_reason === 'suspended';

  function failed(error: unknown) {
    if (isApiError(error, 'NOT_FOUND')) {
      setGone(true);
      void client.invalidateQueries({ queryKey: accountsQuery.queryKey });
    } else if (isApiError(error, 'TOO_MANY_REQUESTS')) {
      setRefused(error.retryAfter ?? 60);
    } else if (isApiError(error, 'ACCOUNT_SUSPENDED')) {
      void client.invalidateQueries({ queryKey: walletQuery.queryKey, exact: true });
    }
  }

  function toast(text: string) {
    const state: ToastState = { toast: text };
    void navigate('.', { replace: true, state });
  }

  const makeDefault = useMutation({
    mutationFn: (account: PayoutAccount) =>
      api(`/wallet/payout-accounts/${account.ulid}`, {
        method: 'PATCH',
        body: { is_default: true },
      }),
    onSuccess: async (_, account) => {
      await client.invalidateQueries({ queryKey: accountsQuery.queryKey });
      toast(t('payout.madeDefault', { name: accountName(t, account) }));
    },
    onError: failed,
  });

  const remove = useMutation({
    mutationFn: (account: PayoutAccount) =>
      api(`/wallet/payout-accounts/${account.ulid}`, { method: 'DELETE' }),
    onSuccess: async (_, account) => {
      setRemoving(null);
      await client.invalidateQueries({ queryKey: ['wallet'] });
      toast(t('payout.removed', { name: accountName(t, account) }));
    },
    onError: (error) => {
      setRemoving(null);
      failed(error);
    },
  });

  const list = accounts.data ?? [];
  const busy = makeDefault.isPending || remove.isPending || wait > 0 || !online;

  let body;
  if (accounts.isPending) {
    body = (
      <div role="status" aria-label={t('payout.loading')} className="grid gap-2 px-4 pt-1 lg:px-6">
        <span className="h-14 rounded-card bg-soft" />
        <span className="h-14 rounded-card bg-soft" />
      </div>
    );
  } else if (!accounts.data) {
    body = (
      <StateBlock
        icon={<CircleAlert size={28} aria-hidden="true" />}
        tone="bad"
        title={t('payout.errorTitle')}
      >
        <p className={stateText}>{t('payout.error')}</p>
        <button type="button" onClick={() => void accounts.refetch()} className={stateButton}>
          {t('common.tryAgain')}
        </button>
      </StateBlock>
    );
  } else if (list.length === 0) {
    body = (
      <StateBlock
        icon={<WalletIcon size={28} aria-hidden="true" />}
        tone="neutral"
        title={t('payout.emptyTitle')}
      >
        <p className={stateText}>{t('payout.empty')}</p>
        {!locked && (
          <Link to="/wallet/accounts/new" className={stateButton}>
            {t('payout.add')}
          </Link>
        )}
      </StateBlock>
    );
  } else {
    body = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 lg:px-6">
        <ul aria-label={t('payout.title')} className={`${card} m-0 list-none py-0`}>
          {list.map((account) => (
            <Row
              key={account.ulid}
              account={account}
              locked={locked}
              now={now}
              onMore={(chosen, button) => {
                opener.current = button;
                setGone(false);
                setMenu(chosen);
              }}
            />
          ))}
        </ul>
        {locked ? (
          <p className="m-0 rounded-card bg-bad-soft px-3 py-2.5 text-[0.875rem] text-bad-ink">
            {t('payout.suspended')}
          </p>
        ) : list.length >= maxAccounts ? (
          <p className="m-0 text-[0.875rem] text-muted">{t('payout.full')}</p>
        ) : (
          <>
            <p className="m-0 text-[0.875rem] text-muted">{t('payout.rules')}</p>
            <Link
              to="/wallet/accounts/new"
              aria-disabled={!online || undefined}
              onClick={(event) => {
                if (!online) event.preventDefault();
              }}
              className="flex min-h-12 items-center justify-center gap-2 rounded-control border border-line-strong bg-card font-bold text-fg aria-disabled:opacity-50"
            >
              <Plus size={18} aria-hidden="true" />
              {t('payout.add')}
            </Link>
          </>
        )}
        {gone && (
          <p
            role="alert"
            className="m-0 rounded-card bg-warn-soft px-3 py-2.5 text-[0.875rem] text-warn-ink"
          >
            {t('payout.gone')}
          </p>
        )}
        <RetryNotice seconds={wait} deadline={until}>
          {(left) => <Trans i18nKey="payout.tooMany" components={{ time: <>{left}</> }} />}
        </RetryNotice>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('payout.title')} fallback="/wallet" />
      {accounts.data && (
        <OfflineBanner
          className="mx-4 mb-3 lg:mx-6"
          lead={t('offline.lead')}
          message={t('payout.offline', { time: clock(accounts.dataUpdatedAt) })}
        />
      )}
      {body}
      <Sheet open={!!menu} onOpenChange={(open) => !open && setMenu(null)}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
          className="mx-auto max-w-[600px] gap-1 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
          <SheetTitle className="m-0 mb-1 text-[0.8125rem] font-bold text-muted">
            {menu ? accountName(t, menu) : ''}
          </SheetTitle>
          {menu && !menu.is_default && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                makeDefault.mutate(menu);
                setMenu(null);
              }}
              className={`${sheetButton} disabled:opacity-50`}
            >
              {t('payout.makeDefault')}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setRemoving(menu);
              setMenu(null);
            }}
            className={`${sheetButton} text-bad-ink disabled:opacity-50`}
          >
            {t('payout.remove')}
          </button>
          <button
            type="button"
            onClick={() => setMenu(null)}
            className="mt-1 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card font-bold text-fg"
          >
            {t('payout.cancel')}
          </button>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={removing ? t('payout.removeTitle', { name: accountName(t, removing) }) : ''}
        confirm={t('payout.remove')}
        cancel={t('payout.keep')}
        busy={remove.isPending}
        disabled={!online}
        onConfirm={() => removing && remove.mutate(removing)}
      >
        {t('payout.removeBody')}
      </ConfirmDialog>
    </div>
  );
}
