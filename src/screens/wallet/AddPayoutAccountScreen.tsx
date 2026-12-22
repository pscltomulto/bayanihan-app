import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError, type ApiError } from '@/api/errors';
import { applyApiErrors } from '@/components/forms/applyApiErrors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { SubBar } from '@/components/shell/SubBar';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { PrimaryButton } from '@/screens/auth/AuthScreen';
import { walletQuery } from '@/wallet/queries';
import type { Channel, PayoutAccount } from '@/wallet/types';
import { accountName } from './PayoutAccountsScreen';
import { weekdayDayTime } from './parts';

type Values = { channel: Channel; account_number: string };

const digits = (value: string) => value.replace(/\D/g, '');

// Shown as 0917 123 4567 while typing; only the digits are sent.
function spaced(value: string) {
  const d = digits(value).slice(0, 11);
  return [d.slice(0, 4), d.slice(4, 7), d.slice(7)].filter(Boolean).join(' ');
}

function Gate({ reverify }: { reverify: boolean }) {
  const { t } = useTranslation();
  return (
    <StateBlock
      icon={<ShieldCheck size={28} aria-hidden="true" />}
      tone="neutral"
      title={reverify ? t('payout.reverifyTitle') : t('payout.tierTitle')}
    >
      <p className={stateText}>{reverify ? t('payout.reverify') : t('payout.tier')}</p>
      <Link to="/verify" className={stateButton}>
        {reverify ? t('payout.verifyAgain') : t('payout.verify')}
      </Link>
      <Link to="/wallet/accounts" className={stateOutline}>
        {t('payout.notNow')}
      </Link>
    </StateBlock>
  );
}

export default function AddPayoutAccountScreen() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const wallet = useQuery(walletQuery);
  const form = useForm<Values>({ defaultValues: { channel: 'gcash', account_number: '' } });
  const channel = useWatch({ control: form.control, name: 'channel' });
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const throttled = isApiError(refusal, 'TOO_MANY_REQUESTS') ? refusal : null;
  const until = useMemo(
    () => (throttled ? deadlineIn(throttled.retryAfter ?? 60) : null),
    [throttled],
  );
  const wait = useCountdown(until);

  const gate = wallet.data?.cash_out.blocked_reason;
  if (isApiError(refusal, 'TIER_TOO_LOW') || gate === 'tier_too_low') {
    return (
      <Screen>
        <Gate reverify={false} />
      </Screen>
    );
  }
  if (isApiError(refusal, 'REVERIFY_REQUIRED') || gate === 'reverify_required') {
    return (
      <Screen>
        <Gate reverify />
      </Screen>
    );
  }

  const fieldError = form.formState.errors.account_number?.message;
  const name = t(`payout.channel.${channel}`);

  async function submit(values: Values) {
    if (!online || sending || wait > 0) return;
    setSending(true);
    setRefusal(null);
    setMessage(null);
    try {
      const { data } = await api<{ data: PayoutAccount }>('/wallet/payout-accounts', {
        method: 'POST',
        body: { channel: values.channel, account_number: digits(values.account_number) },
      });
      form.reset({ channel: 'gcash', account_number: '' });
      await client.invalidateQueries({ queryKey: ['wallet'] });
      const state: ToastState = {
        toast: t('payout.added', {
          name: accountName(t, data),
          when: weekdayDayTime(data.usable_from),
        }),
      };
      void navigate('/wallet/accounts', { replace: true, state });
    } catch (error) {
      setSending(false);
      if (isApiError(error) && error.status === 422) {
        setMessage(applyApiErrors(form, error, ['account_number']));
      } else if (isApiError(error, 'LIMIT_REACHED')) {
        setMessage(t('payout.full'));
      } else if (isApiError(error, 'ACCOUNT_SUSPENDED')) {
        setMessage(t('payout.suspended'));
      } else if (
        isApiError(error, 'TOO_MANY_REQUESTS') ||
        isApiError(error, 'TIER_TOO_LOW') ||
        isApiError(error, 'REVERIFY_REQUIRED')
      ) {
        setRefusal(error);
      } else {
        setMessage(t('payout.failed'));
      }
    }
  }

  const number = form.register('account_number', {
    validate: (value) => /^09\d{9}$/.test(digits(value)) || t('payout.numberInvalid'),
  });
  const label = sending
    ? t('payout.adding')
    : wait > 0
      ? t('payout.submitWait', { channel: name, time: formatCountdown(wait) })
      : t('payout.submit', { channel: name });

  return (
    <Screen>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        className="flex flex-col px-4 pb-6 lg:px-6"
      >
        <fieldset className="m-0 border-0 p-0" disabled={sending}>
          <legend className="p-0 text-[0.875rem] font-semibold">{t('payout.type')}</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {(['gcash', 'maya'] as const).map((item) => (
              <label
                key={item}
                className={cn(
                  'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-control border font-semibold',
                  channel === item
                    ? 'border-pri bg-pri-soft text-pri-ink'
                    : 'border-line-strong bg-card text-fg',
                )}
              >
                <input
                  type="radio"
                  value={item}
                  {...form.register('channel')}
                  className="size-4 accent-pri"
                />
                {t(`payout.channel.${item}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <label htmlFor="account-number" className="mt-4 text-[0.875rem] font-semibold">
          {t('payout.number')}
        </label>
        <input
          id="account-number"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('payout.numberPlaceholder')}
          disabled={sending}
          aria-invalid={!!fieldError || undefined}
          aria-describedby="account-number-hint"
          {...number}
          onChange={(event) => {
            event.target.value = spaced(event.target.value);
            void number.onChange(event);
          }}
          className="mt-1 min-h-12 rounded-control border border-line-strong bg-card px-3 text-[1.0625rem] tabular-nums aria-invalid:border-bad"
        />
        <p
          id="account-number-hint"
          className={cn(
            'm-0 mt-1 text-[0.8125rem]',
            fieldError ? 'font-semibold text-bad-ink' : 'text-muted',
          )}
        >
          {fieldError ?? t('payout.numberHint')}
        </p>
        <p className="m-0 mt-3 rounded-card bg-soft px-3 py-2.5 text-[0.875rem]">
          {t('payout.wait24')}
        </p>
        {message && (
          <p
            role="alert"
            className="m-0 mt-3 rounded-card bg-bad-soft px-3 py-2.5 text-[0.875rem] text-bad-ink"
          >
            {message}
          </p>
        )}
        {wait > 0 && (
          <p
            role="alert"
            className="m-0 mt-3 rounded-card bg-warn-soft px-3 py-2.5 text-[0.875rem] text-warn-ink"
          >
            <Trans
              i18nKey="payout.tooMany"
              components={{
                time: <span className="font-semibold tabular-nums">{formatCountdown(wait)}</span>,
              }}
            />
          </p>
        )}
        {!online && (
          <p className="m-0 mt-3 text-[0.875rem] text-muted">{t('payout.offlineForm')}</p>
        )}
        <div className="mt-4">
          <PrimaryButton disabled={!online || sending || wait > 0}>{label}</PrimaryButton>
        </div>
      </form>
    </Screen>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('payout.addTitle')} fallback="/wallet/accounts" />
      {children}
    </div>
  );
}
