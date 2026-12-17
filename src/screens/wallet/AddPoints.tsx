import { useQuery } from '@tanstack/react-query';
import { Ban, CircleAlert, Clock, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { ApiError, isApiError } from '@/api/errors';
import { formatCountdown } from '@/components/forms/useCountdown';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { useMe } from '@/auth/session';
import { cn } from '@/lib/utils';
import { loadDraft } from '@/post/draft';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { PrimaryButton } from '@/screens/auth/AuthScreen';
import { points as format } from '@/tasks/format';
import { openBlankWindow, safeCheckoutUrl } from '@/wallet/checkout';
import { walletQuery } from '@/wallet/queries';
import type { Channel } from '@/wallet/types';
import { useMoneySend, type Problem } from '@/wallet/useMoneySend';
import { WalletSkeleton } from './parts';

export type AddedState = { openedCashIn?: string; popupBlocked?: boolean };

const chips = [100, 250, 500, 1000];

const gateError = (code: string) => new ApiError({ kind: 'http', status: 403, code, message: '' });

function Blocked({
  title,
  body,
  icon,
  children,
}: {
  title: string;
  body: string;
  icon: ReactNode;
  children?: ReactNode;
}) {
  return (
    <StateBlock icon={icon} tone="neutral" title={title}>
      <p className={stateText}>{body}</p>
      {children}
    </StateBlock>
  );
}

function Refusal({ error }: { error: ApiError }) {
  const { t } = useTranslation();
  if (isApiError(error, 'TIER_TOO_LOW')) {
    return (
      <Blocked
        title={t('cashIn.tierTitle')}
        body={t('cashIn.tier')}
        icon={<UserRound size={28} aria-hidden="true" />}
      >
        <Link to="/profile" className={stateButton}>
          {t('cashIn.finishProfile')}
        </Link>
        <Link to="/wallet" className={stateOutline}>
          {t('cashIn.notNow')}
        </Link>
      </Blocked>
    );
  }
  const suspended = isApiError(error, 'ACCOUNT_SUSPENDED');
  return (
    <Blocked
      title={suspended ? t('cashIn.suspendedTitle') : t('cashIn.notLiveTitle')}
      body={suspended ? t('cashIn.suspended') : t('cashIn.notLive')}
      icon={
        suspended ? <Ban size={28} aria-hidden="true" /> : <Clock size={28} aria-hidden="true" />
      }
    >
      <Link to="/wallet" className={stateButton}>
        {t('cashIn.toWallet')}
      </Link>
    </Blocked>
  );
}

const screenCodes = ['TIER_TOO_LOW', 'ACCOUNT_SUSPENDED', 'PAYMENTS_NOT_LIVE'];

function ProblemNote({ problem, left, wait }: { problem: Problem; left: number; wait: number }) {
  const { t } = useTranslation();
  const box = 'm-0 mt-3 rounded-card px-3 py-2.5 text-[0.875rem]';
  const bad = cn(box, 'bg-bad-soft text-bad-ink');
  switch (problem.kind) {
    case 'unconfirmed':
      return (
        <p role="alert" className={cn(box, 'bg-warn-soft text-warn-ink')}>
          {isApiError(problem.error, 'PAYMENT_PROVIDER_UNAVAILABLE')
            ? t('cashIn.providerUnsure')
            : t('cashIn.unsure')}
        </p>
      );
    case 'throttled':
      return (
        <p role="alert" className={cn(box, 'bg-warn-soft text-warn-ink')}>
          <Trans
            i18nKey="cashIn.tooMany"
            components={{
              time: <span className="font-semibold tabular-nums">{formatCountdown(wait)}</span>,
            }}
          />
        </p>
      );
    case 'conflict':
      return (
        <p role="alert" className={bad}>
          {t('cashIn.conflict')}
        </p>
      );
    case 'unsaved':
      return (
        <p role="alert" className={bad}>
          {t('cashIn.unsaved')}
        </p>
      );
    case 'refused': {
      const errors = problem.error.errors as { limit?: string; max?: number };
      if (problem.error.status === 422) return null;
      return (
        <p role="alert" className={bad}>
          {errors.limit === 'max_pending_cash_ins'
            ? t('cashIn.openPayments')
            : errors.limit === 'cash_in_daily_max'
              ? t('cashIn.dailyMax', {
                  max: format(Number(errors.max ?? 20000)),
                  left: format(left),
                })
              : problem.error.message}
        </p>
      );
    }
  }
}

export function AddPoints({ amount }: { amount: number }) {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const wallet = useQuery(walletQuery);
  const forTask = amount > 0;
  const draft = useQuery({
    queryKey: ['draft-title', me?.ulid],
    queryFn: async () => (await loadDraft(me!.ulid).catch(() => undefined))?.title ?? '',
    enabled: !!me && forTask,
    gcTime: 0,
  });
  const send = useMoneySend(me?.ulid, 'cash_in');
  const [typed, setTyped] = useState<string>(String(forTask ? amount : 500));
  const [channel, setChannel] = useState<Channel>('gcash');
  const [checked, setChecked] = useState(false);

  if (wallet.isPending || !send.loaded) return <WalletSkeleton label={t('wallet.loading')} />;
  if (wallet.isError) {
    return (
      <StateBlock
        icon={<CircleAlert size={28} aria-hidden="true" />}
        tone="bad"
        title={t('addPoints.errorTitle')}
      >
        <p className={stateText}>{t('addPoints.error')}</p>
        <button type="button" onClick={() => void wallet.refetch()} className={stateButton}>
          {t('common.tryAgain')}
        </button>
      </StateBlock>
    );
  }

  const { cash_in: limits, available } = wallet.data;
  const refusal = send.problem?.kind === 'refused' ? send.problem.error : null;
  if (refusal && screenCodes.includes(refusal.code)) return <Refusal error={refusal} />;

  const stored = send.attempt;
  if (!limits.allowed && !stored) {
    const reason = limits.blocked_reason;
    if (reason === 'tier_too_low') return <Refusal error={gateError('TIER_TOO_LOW')} />;
    if (reason === 'suspended') return <Refusal error={gateError('ACCOUNT_SUSPENDED')} />;
    const notLive = reason === 'payments_not_live';
    const resume = { resume: true };
    const kept: ToastState = { toast: t('post.closedToast') };
    if (!forTask) {
      return notLive ? (
        <Refusal error={gateError('PAYMENTS_NOT_LIVE')} />
      ) : (
        <Blocked
          icon={<Clock size={28} aria-hidden="true" />}
          title={t('cashIn.limitTitle')}
          body={t('cashIn.limit')}
        >
          <Link to="/wallet" className={stateButton}>
            {t('cashIn.toWallet')}
          </Link>
        </Blocked>
      );
    }
    return (
      <Blocked
        icon={<Clock size={28} aria-hidden="true" />}
        title={notLive ? t('addPoints.closedTitle') : t('addPoints.blocked')}
        body={
          notLive
            ? t('addPoints.notLive', { available: format(available) })
            : t('addPoints.blockedBody', { available: format(available) })
        }
      >
        <Link to="/post" state={resume} className={stateButton}>
          {t('addPoints.lower')}
        </Link>
        <Link to="/" state={kept} className={stateOutline}>
          {t('addPoints.keep')}
        </Link>
      </Blocked>
    );
  }

  const value = stored ? stored.body.points : Number(typed);
  const shownChannel = stored ? stored.body.channel : channel;
  const name = t(`cashIn.${shownChannel}`);
  const fieldError =
    typed === '' || !Number.isInteger(value)
      ? t('cashIn.whole')
      : value < limits.min
        ? t('cashIn.min', { n: format(limits.min) })
        : value > limits.max
          ? t('cashIn.max', { n: format(limits.max) })
          : value > limits.left_today
            ? t('cashIn.leftToday', { n: format(limits.left_today) })
            : null;
  const apiField =
    refusal?.status === 422
      ? ((refusal.errors as { points?: string[] }).points?.[0] ?? null)
      : null;
  const shownError = stored ? null : (checked && fieldError) || apiField;
  const locked = !!stored;

  function finish(ulid: string, url: string | null, opened: Window | null) {
    const safe = safeCheckoutUrl(url);
    let shown = false;
    if (safe && opened) {
      opened.location.href = safe;
      shown = true;
    } else {
      opened?.close();
    }
    const state: AddedState = { openedCashIn: ulid, popupBlocked: !shown };
    void navigate('/wallet', { replace: true, state });
  }

  async function submit() {
    if (!me) return;
    if (locked) {
      const opened = openBlankWindow();
      const answer = await send.again();
      if (answer) finish(answer.ulid, answer.checkout_url, opened);
      else opened?.close();
      return;
    }
    setChecked(true);
    if (fieldError) return;
    const opened = openBlankWindow();
    const answer = await send.start({ points: value, channel }, { forTask });
    if (answer) finish(answer.ulid, answer.checkout_url, opened);
    else opened?.close();
  }

  const busy = send.sending;
  const waiting = send.wait > 0;
  const label = busy
    ? t('cashIn.opening', { channel: name })
    : waiting
      ? t('cashIn.tryAgainIn', { time: formatCountdown(send.wait) })
      : locked && send.problem?.kind === 'unconfirmed'
        ? t('cashIn.checkAgain')
        : t('cashIn.continue', { channel: name, n: format(Number.isInteger(value) ? value : 0) });
  const chipList = forTask ? [amount, ...chips.filter((chip) => chip > amount)].slice(0, 4) : chips;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="mx-auto flex w-full max-w-[600px] flex-col px-4 pb-6 lg:mx-0 lg:px-6"
    >
      {forTask && draft.isSuccess && (
        <p className="m-0 mb-3 rounded-card bg-pri-soft px-3 py-2.5 text-[0.9375rem] text-pri-ink">
          {draft.data ? (
            <Trans
              i18nKey="cashIn.forTask"
              values={{ title: draft.data, n: format(amount) }}
              components={{ b: <b className="wrap-anywhere" /> }}
            />
          ) : (
            t('cashIn.forTaskNoTitle', { n: format(amount) })
          )}
        </p>
      )}
      <label htmlFor="points" className="text-[0.875rem] font-semibold">
        {t('cashIn.amount')}
      </label>
      <div className="mt-1 flex items-baseline gap-2">
        <input
          id="points"
          inputMode="numeric"
          autoComplete="off"
          value={locked ? String(value) : typed}
          readOnly={locked}
          disabled={busy}
          aria-invalid={!!shownError || undefined}
          aria-describedby={shownError ? 'points-error points-limits' : 'points-limits'}
          onChange={(event) => setTyped(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          className="min-h-12 w-36 rounded-control border border-line-strong bg-card px-3 text-[1.25rem] font-bold tabular-nums read-only:bg-soft"
        />
        <span className="text-[0.9375rem] text-muted tabular-nums">
          {t('cashIn.amountValue', { n: format(Number.isInteger(value) ? value : 0) })}
        </span>
      </div>
      {shownError && (
        <p id="points-error" className="m-0 mt-1 text-[0.875rem] font-semibold text-bad-ink">
          {shownError}
        </p>
      )}
      {!locked && (
        <div role="group" aria-label={t('cashIn.amount')} className="mt-2 flex flex-wrap gap-2">
          {chipList.map((chip, index) => (
            <button
              key={chip}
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
              {forTask && index === 0 ? t('cashIn.needed', { n: format(chip) }) : format(chip)}
            </button>
          ))}
        </div>
      )}
      <p id="points-limits" className="m-0 mt-2 text-[0.8125rem] text-muted">
        {t('cashIn.limits', {
          min: format(limits.min),
          max: format(limits.max),
          left: format(limits.left_today),
        })}
      </p>
      <fieldset className="m-0 mt-4 border-0 p-0" disabled={locked || busy}>
        <legend className="p-0 text-[0.875rem] font-semibold">{t('cashIn.payWith')}</legend>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {(['gcash', 'maya'] as const).map((item) => (
            <label
              key={item}
              className={cn(
                'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-control border font-semibold',
                shownChannel === item
                  ? 'border-pri bg-pri-soft text-pri-ink'
                  : 'border-line-strong bg-card text-fg',
              )}
            >
              <input
                type="radio"
                name="channel"
                value={item}
                checked={shownChannel === item}
                onChange={() => setChannel(item)}
                className="size-4 accent-pri"
              />
              {t(`cashIn.${item}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="m-0 mt-2 text-[0.8125rem] text-muted">{t('cashIn.fee', { channel: name })}</p>
      {send.problem && (
        <ProblemNote problem={send.problem} left={limits.left_today} wait={send.wait} />
      )}
      {!online && <p className="m-0 mt-3 text-[0.875rem] text-muted">{t('cashIn.offline')}</p>}
      <div className="mt-4">
        <PrimaryButton disabled={!online || busy || waiting}>{label}</PrimaryButton>
      </div>
    </form>
  );
}
