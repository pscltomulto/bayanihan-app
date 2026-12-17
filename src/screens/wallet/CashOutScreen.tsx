import { useQuery } from '@tanstack/react-query';
import {
  Ban,
  Check,
  ChevronRight,
  CircleAlert,
  Clock,
  PauseCircle,
  ShieldCheck,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { isApiError, type ApiError } from '@/api/errors';
import { useMe } from '@/auth/session';
import { formatCountdown } from '@/components/forms/useCountdown';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { PrimaryButton, primaryButton } from '@/screens/auth/AuthScreen';
import { points as format } from '@/tasks/format';
import type { CashBlocked } from '@/tasks/types';
import { accountsQuery, walletQuery } from '@/wallet/queries';
import type { PayoutAccount } from '@/wallet/types';
import { useMoneySend } from '@/wallet/useMoneySend';
import { accountName } from './PayoutAccountsScreen';
import { nextManilaDay, peso, WalletSkeleton, weekdayDay, weekdayDayTime } from './parts';

const sheetClass =
  'mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]';

function Blocked({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: { to: string; label: string };
}) {
  const { t } = useTranslation();
  return (
    <StateBlock icon={icon} tone="neutral" title={title}>
      <p className={stateText}>{body}</p>
      {action ? (
        <>
          <Link to={action.to} className={stateButton}>
            {action.label}
          </Link>
          <Link to="/wallet" className={stateOutline}>
            {t('cashOut.notNow')}
          </Link>
        </>
      ) : (
        <Link to="/wallet" className={stateButton}>
          {t('cashOut.toWallet')}
        </Link>
      )}
    </StateBlock>
  );
}

// One screen for each reason the wallet or the API gives for not cashing out.
function BlockedFor({ reason, now }: { reason: CashBlocked | 'frozen'; now: number }) {
  const { t } = useTranslation();
  switch (reason) {
    case 'payments_not_live':
      return (
        <Blocked
          icon={<Clock size={28} aria-hidden="true" />}
          title={t('cashOut.notLiveTitle')}
          body={t('cashOut.notLive')}
        />
      );
    case 'suspended':
      return (
        <Blocked
          icon={<Ban size={28} aria-hidden="true" />}
          title={t('cashOut.suspendedTitle')}
          body={t('cashOut.suspended')}
        />
      );
    case 'tier_too_low':
      return (
        <Blocked
          icon={<ShieldCheck size={28} aria-hidden="true" />}
          title={t('cashOut.tierTitle')}
          body={t('cashOut.tier')}
          action={{ to: '/verify', label: t('cashOut.verify') }}
        />
      );
    case 'reverify_required':
      return (
        <Blocked
          icon={<ShieldCheck size={28} aria-hidden="true" />}
          title={t('cashOut.reverifyTitle')}
          body={t('cashOut.reverify')}
          action={{ to: '/verify', label: t('cashOut.verifyAgain') }}
        />
      );
    case 'no_payout_account':
      return (
        <Blocked
          icon={<ShieldCheck size={28} aria-hidden="true" />}
          title={t('cashOut.noAccountTitle')}
          body={t('cashOut.noAccount')}
          action={{ to: '/wallet/accounts/new', label: t('cashOut.addNumber') }}
        />
      );
    case 'limit_reached':
      return (
        <Blocked
          icon={<Clock size={28} aria-hidden="true" />}
          title={t('cashOut.dailyTitle')}
          body={t('cashOut.daily', { when: weekdayDay(nextManilaDay(now)) })}
        />
      );
    default:
      return (
        <Blocked
          icon={<PauseCircle size={28} aria-hidden="true" />}
          title={t('cashOut.frozenTitle')}
          body={t('cashOut.frozen')}
        />
      );
  }
}

function refusalReason(error: ApiError | null): CashBlocked | 'frozen' | null {
  if (!error) return null;
  if (error.code === 'PAYMENTS_NOT_LIVE') return 'payments_not_live';
  if (error.code === 'ACCOUNT_SUSPENDED') return 'suspended';
  if (error.code === 'TIER_TOO_LOW') return 'tier_too_low';
  if (error.code === 'REVERIFY_REQUIRED') return 'reverify_required';
  if (error.code === 'CASH_OUT_FROZEN') return 'frozen';
  if (isApiError(error, 'LIMIT_REACHED')) return 'limit_reached';
  return null;
}

function Note({ tone, children }: { tone: 'warn' | 'bad'; children: ReactNode }) {
  return (
    <p
      role="alert"
      className={cn(
        'm-0 mt-3 rounded-card px-3 py-2.5 text-[0.875rem]',
        tone === 'warn' ? 'bg-warn-soft text-warn-ink' : 'bg-bad-soft text-bad-ink',
      )}
    >
      {children}
    </p>
  );
}

function Picker({
  open,
  onOpenChange,
  accounts,
  chosen,
  now,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: PayoutAccount[];
  chosen: string | null;
  now: number;
  onPick: (ulid: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        className={sheetClass}
      >
        <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
        <SheetTitle className="m-0 mb-1 text-[1.0625rem] font-bold">
          {t('cashOut.pickTitle')}
        </SheetTitle>
        <ul className="m-0 list-none p-0">
          {accounts.map((account) => {
            const cooling = Date.parse(account.usable_from) > now;
            return (
              <li key={account.ulid} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  disabled={cooling}
                  aria-pressed={chosen === account.ulid}
                  onClick={() => {
                    onPick(account.ulid);
                    onOpenChange(false);
                  }}
                  className="flex min-h-14 w-full items-center gap-2 py-2 text-left text-fg disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold tabular-nums">
                      {accountName(t, account)}
                      {account.is_default && (
                        <span className="ml-2 text-[0.8125rem] font-normal text-muted">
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
                  {chosen === account.ulid && (
                    <Check size={18} aria-hidden="true" className="text-pri" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {accounts.length < 3 && (
          <Link
            to="/wallet/accounts/new"
            className="mt-2 flex min-h-12 items-center justify-center rounded-control border border-line bg-card font-bold text-fg"
          >
            {t('cashOut.addNumber')}
          </Link>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default function CashOutScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const wallet = useQuery(walletQuery);
  const accounts = useQuery(accountsQuery);
  const send = useMoneySend(me?.ulid, 'cash_out');
  const [now] = useState(() => Date.now());
  const [typed, setTyped] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [picking, setPicking] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const screen = (children: ReactNode) => (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('cashOut.title')} fallback="/wallet" />
      {children}
    </div>
  );

  if (wallet.isPending || accounts.isPending || !send.loaded) {
    return screen(<WalletSkeleton label={t('wallet.loading')} />);
  }
  if (!wallet.data || !accounts.data) {
    return screen(
      <StateBlock
        icon={<CircleAlert size={28} aria-hidden="true" />}
        tone="bad"
        title={t('wallet.errorTitle')}
      >
        <p className={stateText}>{t('wallet.error')}</p>
        <button
          type="button"
          onClick={() => void Promise.all([wallet.refetch(), accounts.refetch()])}
          className={stateButton}
        >
          {t('common.tryAgain')}
        </button>
      </StateBlock>,
    );
  }

  const refusal = send.problem?.kind === 'refused' ? send.problem.error : null;
  const stored = send.attempt;
  const refusedFor = refusalReason(refusal);
  if (refusedFor) return screen(<BlockedFor reason={refusedFor} now={now} />);
  const gate = wallet.data.cash_out;
  if (!gate.allowed && !stored) {
    return screen(<BlockedFor reason={gate.blocked_reason ?? 'frozen'} now={now} />);
  }

  const available = wallet.data.available;
  const list = accounts.data;
  const usable = list.filter((account) => Date.parse(account.usable_from) <= now);
  const fallback = (usable.find((account) => account.is_default) ?? usable[0])?.ulid ?? null;
  const accountUlid = stored ? stored.body.payout_account : (picked ?? fallback);
  const account = list.find((item) => item.ulid === accountUlid) ?? null;
  const defaultPoints = Math.min(1000, available);
  const text = typed ?? String(defaultPoints);
  const value = stored ? stored.body.points : Number(text);
  const whole = text !== '' && Number.isInteger(value);
  const receives = whole ? Math.max(value - gate.fee, 0) : 0;
  const channel = account ? t(`payout.channel.${account.channel}`) : '';

  const fieldError = !whole
    ? t('cashOut.whole')
    : value < gate.min
      ? t('cashOut.min', { n: format(gate.min) })
      : value > gate.max
        ? t('cashOut.max', { n: format(gate.max) })
        : value > available
          ? t('cashOut.insufficient', { n: format(available) })
          : null;
  const apiField =
    refusal?.status === 422
      ? ((refusal.errors as { points?: string[]; payout_account?: string[] }).points?.[0] ??
        (refusal.errors as { payout_account?: string[] }).payout_account?.[0] ??
        null)
      : isApiError(refusal, 'INSUFFICIENT_POINTS')
        ? t('cashOut.insufficient', { n: format(available) })
        : null;
  const shownError = stored ? null : (checked && fieldError) || apiField;
  const cooling = isApiError(refusal, 'PAYOUT_ACCOUNT_COOLING_DOWN') ? refusal : null;

  async function confirm() {
    if (!account) return;
    const answer = await send.start({ points: value, payout_account: account.ulid });
    setReviewing(false);
    if (answer) void navigate(`/wallet/cash-outs/${answer.ulid}`, { replace: true });
  }

  async function again() {
    const answer = await send.again();
    if (answer) void navigate(`/wallet/cash-outs/${answer.ulid}`, { replace: true });
  }

  const waiting = send.wait > 0;
  const unconfirmed = stored && send.problem?.kind === 'unconfirmed';
  const label = send.sending
    ? t('cashOut.sending')
    : waiting
      ? t('cashOut.reviewWait', { time: formatCountdown(send.wait) })
      : stored
        ? t('cashOut.checkAgain')
        : t('cashOut.review');
  const chips = [500, 1000].filter((chip) => chip <= available && chip >= gate.min);

  return screen(
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!online || send.sending || waiting) return;
        if (stored) {
          void again();
          return;
        }
        setChecked(true);
        if (fieldError || !account) return;
        send.clearProblem();
        setReviewing(true);
      }}
      className="flex flex-col px-4 pb-6 lg:px-6"
    >
      <label htmlFor="cash-out-points" className="text-[0.875rem] font-semibold">
        {t('cashOut.amount')}
      </label>
      <div className="mt-1 flex items-baseline gap-2">
        <input
          id="cash-out-points"
          inputMode="numeric"
          autoComplete="off"
          value={stored ? String(value) : text}
          readOnly={!!stored}
          disabled={send.sending}
          aria-invalid={!!shownError || undefined}
          aria-describedby={shownError ? 'cash-out-error cash-out-limits' : 'cash-out-limits'}
          onChange={(event) => setTyped(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          className="min-h-12 w-36 rounded-control border border-line-strong bg-card px-3 text-[1.25rem] font-bold tabular-nums read-only:bg-soft"
        />
        <span className="text-[0.9375rem] text-muted tabular-nums">
          {t('cashOut.amountValue', { n: format(whole ? value : 0) })}
        </span>
      </div>
      {shownError && (
        <p id="cash-out-error" className="m-0 mt-1 text-[0.875rem] font-semibold text-bad-ink">
          {shownError}
        </p>
      )}
      {!stored && (
        <div role="group" aria-label={t('cashOut.amount')} className="mt-2 flex flex-wrap gap-2">
          {[...chips, available].map((chip, index) => {
            const all = index === chips.length;
            return (
              <button
                key={all ? 'all' : chip}
                type="button"
                aria-pressed={value === chip}
                onClick={() => setTyped(String(chip))}
                className={cn(
                  'min-h-11 rounded-full border px-3 text-[0.875rem] font-semibold tabular-nums',
                  value === chip
                    ? 'border-pri bg-pri-soft text-pri-ink'
                    : 'border-line-strong bg-card text-fg',
                )}
              >
                {all ? t('cashOut.all', { n: format(chip) }) : format(chip)}
              </button>
            );
          })}
        </div>
      )}
      <p id="cash-out-limits" className="m-0 mt-2 text-[0.8125rem] text-muted">
        {t('cashOut.limits', {
          min: format(gate.min),
          max: format(gate.max),
          available: format(available),
        })}
      </p>

      <p className="m-0 mt-4 text-[0.875rem] font-semibold">{t('cashOut.sendTo')}</p>
      <div className="mt-1 flex min-h-14 items-center gap-2 rounded-card border border-line bg-card px-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold tabular-nums">
            {account ? accountName(t, account) : '—'}
          </span>
          {account && (
            <span className="block text-[0.8125rem] text-muted">
              {account.is_default ? t('cashOut.defaultVerified') : t('cashOut.verifiedOnly')}
            </span>
          )}
        </span>
        {!stored && (
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="-mr-2 inline-flex min-h-11 items-center gap-1 px-2 font-bold text-pri-ink"
          >
            {t('cashOut.change')}
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <dl className="m-0 mt-4 grid gap-1 text-[0.9375rem] tabular-nums">
        <div className="flex justify-between gap-3">
          <dt>{t('cashOut.line', { n: format(whole ? value : 0) })}</dt>
        </div>
        <div className="flex justify-between gap-3 text-muted">
          <dt>{t('cashOut.fee')}</dt>
          <dd className="m-0">{t('cashOut.feeValue', { n: format(gate.fee) })}</dd>
        </div>
        <div className="flex justify-between gap-3 font-bold">
          <dt>{t('cashOut.receives', { channel: channel || t('payout.channel.gcash') })}</dt>
          <dd className="m-0">{peso(receives)}</dd>
        </div>
      </dl>

      {unconfirmed && <Note tone="warn">{t('cashOut.unsure')}</Note>}
      {send.problem?.kind === 'conflict' && <Note tone="bad">{t('cashOut.conflict')}</Note>}
      {send.problem?.kind === 'unsaved' && <Note tone="bad">{t('cashOut.unsaved')}</Note>}
      {cooling && account && (
        <>
          <Note tone="warn">
            {t('cashOut.cooling', {
              account: accountName(t, account),
              when: weekdayDayTime(
                (cooling.errors as { available_at?: string }).available_at ?? account.usable_from,
              ),
            })}
          </Note>
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="mt-2 min-h-11 self-start font-bold text-pri-ink underline"
          >
            {t('cashOut.pickAnother')}
          </button>
        </>
      )}
      {refusal &&
        !cooling &&
        !apiField &&
        refusal.status !== 422 &&
        !isApiError(refusal, 'INSUFFICIENT_POINTS') && (
          <Note tone="bad">{t('cashOut.failed')}</Note>
        )}
      {waiting && (
        <Note tone="warn">
          <Trans
            i18nKey="cashOut.tooMany"
            components={{
              time: (
                <span className="font-semibold tabular-nums">{formatCountdown(send.wait)}</span>
              ),
            }}
          />
        </Note>
      )}
      {!online && <p className="m-0 mt-3 text-[0.875rem] text-muted">{t('cashOut.offline')}</p>}
      <div className="mt-4">
        <PrimaryButton disabled={!online || send.sending || waiting}>{label}</PrimaryButton>
      </div>

      <Picker
        open={picking}
        onOpenChange={setPicking}
        accounts={list}
        chosen={accountUlid}
        now={now}
        onPick={(ulid) => {
          setPicked(ulid);
          send.clearProblem();
        }}
      />
      <Sheet open={reviewing} onOpenChange={(open) => !send.sending && setReviewing(open)}>
        <SheetContent side="bottom" showCloseButton={false} className={sheetClass}>
          <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
          <SheetTitle className="m-0 text-[1.125rem] font-bold">
            {t('cashOut.confirmTitle', { n: format(whole ? value : 0) })}
          </SheetTitle>
          <SheetDescription className="m-0 mt-1 text-[0.9375rem] text-fg">
            {account &&
              t('cashOut.confirmBody', { peso: peso(receives), account: accountName(t, account) })}
          </SheetDescription>
          <dl className="m-0 mt-2 divide-y divide-line border-y border-line text-[0.9375rem] tabular-nums">
            <div className="flex justify-between gap-3 py-2">
              <dt>{t('cashOut.fromAvailable')}</dt>
              <dd className="m-0 font-semibold">
                {t('cashOut.feeValue', { n: format(whole ? value : 0) })}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-2">
              <dt>{t('cashOut.feeShort')}</dt>
              <dd className="m-0 font-semibold">
                {t('cashOut.feeValue', { n: format(gate.fee) })}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-2 font-bold">
              <dt>{t('cashOut.receives', { channel })}</dt>
              <dd className="m-0">{peso(receives)}</dd>
            </div>
          </dl>
          <p className="m-0 mt-2 text-[0.875rem] text-muted">
            {t('cashOut.leaves', { n: format(Math.max(available - (whole ? value : 0), 0)) })}
          </p>
          <button
            type="button"
            disabled={send.sending || !online}
            onClick={() => void confirm()}
            className={primaryButton}
          >
            {send.sending
              ? t('cashOut.sending')
              : t('cashOut.confirm', { n: format(whole ? value : 0) })}
          </button>
          <button
            type="button"
            disabled={send.sending}
            onClick={() => setReviewing(false)}
            className="mt-2 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card font-bold text-fg disabled:opacity-50"
          >
            {t('cashOut.change')}
          </button>
        </SheetContent>
      </Sheet>
    </form>,
  );
}
