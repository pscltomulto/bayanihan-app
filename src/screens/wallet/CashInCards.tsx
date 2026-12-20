import { useQueries, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Clock, ExternalLink, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { isApiError } from '@/api/errors';
import { useMe } from '@/auth/session';
import type { ToastState } from '@/components/shell/Toast';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { clock } from '@/lib/format';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { points } from '@/tasks/format';
import { trackCashIn, trackedCashIns, untrackCashIn, type TrackedCashIn } from '@/wallet/attempts';
import { safeCheckoutUrl } from '@/wallet/checkout';
import { cashInQuery, walletQuery } from '@/wallet/queries';
import type { CashIn } from '@/wallet/types';
import type { AddedState } from './AddPoints';
import { Notice, noticeAction, weekdayDayTime } from './parts';

const fastMs = 5_000;
const slowMs = 15_000;
const fastForMs = 2 * 60_000;
// A page can still be paid in its last minutes, so polling runs a little past expires_at.
const graceMs = 5 * 60_000;

export function pollEvery(cashIn: CashIn | undefined, startedAt: number, now = Date.now()) {
  if (cashIn && cashIn.status !== 'pending') return false;
  if (cashIn?.expires_at && now > Date.parse(cashIn.expires_at) + graceMs) return false;
  return now - startedAt < fastForMs ? fastMs : slowMs;
}

function centavos(value: number) {
  return `₱${(value / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function PendingSheet({
  open,
  onOpenChange,
  cashIn,
  channel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cashIn: CashIn;
  channel: string;
}) {
  const { t } = useTranslation();
  const url = safeCheckoutUrl(cashIn.checkout_url);
  const row = 'flex justify-between gap-3 py-2 text-[0.9375rem]';
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
        <SheetTitle className="m-0 text-[1.125rem] font-bold">
          {t('cashIn.sheetTitle', { n: points(cashIn.points) })}
        </SheetTitle>
        <SheetDescription className="m-0 mt-1 text-[0.9375rem] text-fg">
          {t('cashIn.sheetBody', { channel })}
        </SheetDescription>
        <dl className="m-0 mt-2 divide-y divide-line border-y border-line tabular-nums">
          <div className={row}>
            <dt>{t('cashIn.points')}</dt>
            <dd className="m-0 font-semibold">
              {t('wallet.ptsPeso', { n: points(cashIn.points) })}
            </dd>
          </div>
          <div className={row}>
            <dt>{t('cashIn.charged', { channel })}</dt>
            <dd className="m-0 font-semibold">{centavos(cashIn.amount_charged_centavos)}</dd>
          </div>
          {cashIn.expires_at && (
            <div className={row}>
              <dt>{t('cashIn.openUntil')}</dt>
              <dd className="m-0 font-semibold">{weekdayDayTime(cashIn.expires_at)}</dd>
            </div>
          )}
        </dl>
        <p className="m-0 mt-2 text-[0.875rem] text-muted">
          {t('cashIn.alreadyPaid', { channel })}
        </p>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className={primaryButton}>
            {t('cashIn.openAgain')}
            <ExternalLink size={16} aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="mt-2 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card font-bold text-fg"
        >
          {t('cashIn.close')}
        </button>
      </SheetContent>
    </Sheet>
  );
}

function Pending({ cashIn, blocked }: { cashIn: CashIn; blocked: boolean }) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const [open, setOpen] = useState(false);
  const channel = t(`cashIn.${cashIn.channel}`);
  const url = safeCheckoutUrl(cashIn.checkout_url);
  return (
    <>
      {!online && (
        <p className="m-0 rounded-card bg-soft px-3 py-2.5 text-[0.875rem] text-muted">
          {t('cashIn.pendingOffline')}
        </p>
      )}
      <section className="rounded-card border border-warn bg-warn-soft text-warn-ink">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex w-full items-start gap-2 px-3 py-3 text-left"
        >
          <Clock size={18} aria-hidden="true" className="mt-0.5 flex-none" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">
              {t('cashIn.pendingTitle', { n: points(cashIn.points), channel })}
            </span>
            {cashIn.expires_at && (
              <span className="block text-[0.8125rem]">
                {t('cashIn.pendingUntil', { when: weekdayDayTime(cashIn.expires_at) })}
              </span>
            )}
            <span className="mt-1 block text-[0.875rem]">{t('cashIn.pendingNote')}</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" className="mt-0.5 flex-none" />
        </button>
        {blocked && url && (
          <div className="border-t border-warn px-3 py-2.5 text-[0.875rem]">
            <p className="m-0">{t('cashIn.blockedPopup')}</p>
            <a href={url} target="_blank" rel="noopener noreferrer" className={noticeAction}>
              {t('cashIn.openPage')}
              <ExternalLink size={14} aria-hidden="true" className="ml-1" />
            </a>
          </div>
        )}
      </section>
      <PendingSheet open={open} onOpenChange={setOpen} cashIn={cashIn} channel={channel} />
    </>
  );
}

function Result({
  cashIn,
  item,
  onDismiss,
}: {
  cashIn: CashIn;
  item: TrackedCashIn;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const channel = t(`cashIn.${cashIn.channel}`);
  const n = points(cashIn.points);
  const at = weekdayDayTime(cashIn.created_at);
  const again = `/wallet/add${item.forTask ? `?amount=${cashIn.points}` : ''}`;
  const expired = cashIn.status === 'expired';
  const [title, body] = expired
    ? [
        t('cashIn.expiredTitle', { n }),
        t('cashIn.expired', { when: cashIn.expires_at ? clock(cashIn.expires_at) : '' }),
      ]
    : cashIn.failure_reason === 'declined'
      ? [t('cashIn.declinedTitle', { channel, n }), t('cashIn.declined', { when: at })]
      : cashIn.failure_reason === 'cancelled'
        ? [t('cashIn.cancelledTitle', { n }), t('cashIn.cancelled', { when: at })]
        : [t('cashIn.errorTitle', { channel }), t('cashIn.error', { channel, when: at })];
  return (
    <Notice
      tone={expired ? 'warn' : 'bad'}
      title={title}
      action={
        <span className="flex items-center gap-1">
          <Link to={again} className={noticeAction}>
            {expired ? t('cashIn.startAgain') : t('cashIn.tryAgain')}
          </Link>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('cashIn.dismiss')}
            className="mt-2 grid size-11 place-items-center rounded-full"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </span>
      }
    >
      <p className="m-0">{body}</p>
    </Notice>
  );
}

// Unfinished payments started on this phone; the API has no list of open cash-ins to read instead.
export function CashInCards() {
  const { t } = useTranslation();
  const me = useMe();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const added = (location.state as AddedState | null) ?? null;
  const [tracked, setTracked] = useState<TrackedCashIn[]>([]);
  const settled = useRef(new Set<string>());
  const account = me?.ulid;
  const shownFor = useRef<string | undefined>(account);

  useEffect(() => {
    shownFor.current = account;
    return () => {
      shownFor.current = undefined;
    };
  }, [account]);

  useEffect(() => {
    if (!account) return;
    let live = true;
    void trackedCashIns(account).then((list) => {
      if (live) setTracked(list);
    });
    return () => {
      live = false;
    };
  }, [account, added?.openedCashIn]);

  const reads = useQueries({
    queries: tracked.map((item) => ({
      ...cashInQuery(item.ulid),
      refetchInterval: (query: { state: { data?: CashIn } }) =>
        pollEvery(query.state.data, item.created_at ?? Date.now()),
      refetchIntervalInBackground: false,
    })),
  });

  useEffect(() => {
    if (!account) return;
    async function announce(item: TrackedCashIn, paid: CashIn) {
      const asked = Date.now();
      await client.invalidateQueries({ queryKey: ['wallet'] });
      const fresh = client.getQueryState(walletQuery.queryKey);
      // The read can outlast the screen or the account (a switch drops the wallet read first);
      // a toast then would pull someone back here or speak for the old account.
      if (!fresh || shownFor.current !== account) return;
      const available = fresh?.data && fresh.dataUpdatedAt >= asked ? fresh.data.available : null;
      const n = points(paid.points);
      const toast: ToastState = item.dismissed
        ? { toast: t('cashIn.late', { n, channel: t(`cashIn.${paid.channel}`) }) }
        : item.forTask
          ? {
              toast:
                available === null
                  ? t('cashIn.paidToast', { n })
                  : t('cashIn.paidForTask', { n, available: points(available) }),
              toastAction: { label: t('cashIn.backToTask'), to: '/post', state: { resume: true } },
            }
          : { toast: t('cashIn.paidToast', { n }) };
      void navigate('.', { replace: true, state: toast });
    }

    tracked.forEach((item, index) => {
      const read = reads[index];
      if (!read || settled.current.has(item.ulid)) return;
      const paid = read.data?.status === 'paid' ? read.data : null;
      if (!paid && !isApiError(read.error, 'NOT_FOUND')) return;
      settled.current.add(item.ulid);
      void untrackCashIn(account, item.ulid).then(() =>
        setTracked((list) => list.filter((known) => known.ulid !== item.ulid)),
      );
      if (!paid) return;
      void announce(item, paid);
    });
  }, [reads, tracked, account, client, navigate, t]);

  async function dismiss(item: TrackedCashIn, read: CashIn) {
    if (!account) return;
    // A closed page can still be paid late, so an expired one is kept, hidden, to say so if it is.
    if (read.status === 'expired') await trackCashIn(account, { ...item, dismissed: true });
    else await untrackCashIn(account, item.ulid);
    setTracked(await trackedCashIns(account));
  }

  return (
    <>
      {tracked.map((item, index) => {
        const answer = reads[index]?.data;
        if (!answer || item.dismissed || answer.status === 'paid') return null;
        // Polling has stopped by then, so a page still pending is shown as closed rather than waiting forever.
        const read: CashIn =
          answer.status === 'pending' && pollEvery(answer, 0) === false
            ? { ...answer, status: 'expired' }
            : answer;
        if (read.status === 'pending') {
          return (
            <Pending
              key={item.ulid}
              cashIn={read}
              blocked={added?.openedCashIn === item.ulid && !!added.popupBlocked}
            />
          );
        }
        return (
          <Result
            key={item.ulid}
            cashIn={read}
            item={item}
            onDismiss={() => void dismiss(item, read)}
          />
        );
      })}
    </>
  );
}
