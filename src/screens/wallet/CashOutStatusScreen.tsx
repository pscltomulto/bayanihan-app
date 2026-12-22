import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { Check, CircleAlert, Clock, SearchX, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { points } from '@/tasks/format';
import { cashOutQuery, errorStreak, pollAfterError } from '@/wallet/queries';
import type { CashOut, CashOutStatus } from '@/wallet/types';
import { card, peso, weekdayDayTime } from './parts';

const pollMs = 15_000;
const tones: Record<CashOutStatus, string> = {
  requested: 'bg-warn-soft text-warn-ink',
  processing: 'bg-warn-soft text-warn-ink',
  paid: 'bg-ok-soft text-ok-ink',
  failed: 'bg-bad-soft text-bad-ink',
  refunded: 'bg-soft text-fg',
};

type Step = { state: 'done' | 'now' | 'next' | 'bad'; title: string; note?: string };

function steps(t: TFunction, cashOut: CashOut): Step[] {
  const channel = t(`payout.channel.${cashOut.channel}`);
  const account = `${channel} ${cashOut.account_number_masked}`;
  const requested = t('cashOutStatus.requestedAt', { when: weekdayDayTime(cashOut.created_at) });
  const n = points(cashOut.points);
  switch (cashOut.status) {
    case 'requested':
    case 'processing':
      return [
        {
          state: 'done',
          title: t(`cashOutStatus.status.${cashOut.status}`),
          note: `${requested} · ${t('cashOutStatus.movedToCashing', { n })}`,
        },
        {
          state: 'now',
          title: t('cashOutStatus.sending', { channel }),
          note:
            cashOut.status === 'requested'
              ? t('cashOutStatus.sendingNote')
              : t('cashOutStatus.sendingSlow'),
        },
        { state: 'next', title: t('cashOutStatus.paid') },
      ];
    case 'paid':
      return [
        { state: 'done', title: requested },
        { state: 'done', title: t('cashOutStatus.sent', { channel }) },
        {
          state: 'done',
          title: cashOut.paid_at
            ? t('cashOutStatus.paidAt', {
                when: weekdayDayTime(cashOut.paid_at),
                peso: peso(cashOut.net_amount),
                account,
              })
            : t('cashOutStatus.paid'),
        },
      ];
    case 'failed':
      return [
        { state: 'done', title: requested },
        {
          state: 'bad',
          title: t('cashOutStatus.notAccepted', { channel }),
          note: t('cashOutStatus.safe', { n }),
        },
        {
          state: 'now',
          title: t('cashOutStatus.retries'),
          note: t('cashOutStatus.retriesNote', { n }),
        },
      ];
    case 'refunded':
      return [
        { state: 'done', title: requested },
        { state: 'bad', title: t('cashOutStatus.notAccepted', { channel }) },
        { state: 'done', title: t('cashOutStatus.back'), note: t('cashOutStatus.backNote', { n }) },
      ];
  }
}

const dots: Record<Step['state'], ReactNode> = {
  done: <Check size={14} aria-hidden="true" />,
  now: <Clock size={14} aria-hidden="true" />,
  next: null,
  bad: <X size={14} aria-hidden="true" />,
};

const dotTone: Record<Step['state'], string> = {
  done: 'bg-ok text-white',
  now: 'bg-warn text-white',
  next: 'border-2 border-line-strong bg-card',
  bad: 'bg-bad text-white',
};

function Body({ cashOut }: { cashOut: CashOut }) {
  const { t } = useTranslation();
  const channel = t(`payout.channel.${cashOut.channel}`);
  const account = `${channel} ${cashOut.account_number_masked}`;
  const refunded = cashOut.status === 'refunded';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 pb-6 lg:px-6">
      <section className={card} aria-label={t('cashOutStatus.title')}>
        <p className="m-0 text-[2rem] leading-tight font-bold tabular-nums">
          {refunded ? `${points(cashOut.points)} pts` : peso(cashOut.net_amount)}
        </p>
        <p className="m-0 mt-1 text-[0.9375rem] text-muted tabular-nums">
          {refunded
            ? t('cashOutStatus.returned', { account })
            : t('cashOutStatus.route', {
                points: points(cashOut.points),
                fee: points(cashOut.fee),
                account,
              })}
        </p>
        <span
          className={cn(
            'mt-2 inline-block rounded-full px-2.5 py-0.5 text-[0.8125rem] font-bold',
            tones[cashOut.status],
          )}
        >
          {t(`cashOutStatus.status.${cashOut.status}`)}
        </span>
      </section>
      <ol aria-label={t('cashOutStatus.steps')} className="m-0 grid list-none gap-0 p-0">
        {steps(t, cashOut).map((step, index, all) => (
          <li key={index} className="relative flex gap-3 pb-4 last:pb-0">
            {index < all.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-6 bottom-0 left-[11px] w-0.5 bg-line"
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'relative z-10 grid size-6 flex-none place-items-center rounded-full',
                dotTone[step.state],
              )}
            >
              {dots[step.state]}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn('block font-semibold', step.state === 'next' && 'text-muted')}>
                {step.title}
              </span>
              {step.note && <span className="block text-[0.875rem] text-muted">{step.note}</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function CashOutStatusScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const client = useQueryClient();
  const [streak] = useState(() =>
    errorStreak(client.getQueryState(cashOutQuery(ulid).queryKey)?.errorUpdateCount),
  );
  const cashOut = useQuery({
    ...cashOutQuery(ulid),
    refetchInterval: (query) => {
      const errors = streak(query.state);
      return query.state.error
        ? pollAfterError(query.state.error, errors)
        : query.state.data && ['paid', 'refunded'].includes(query.state.data.status)
          ? false
          : pollMs;
    },
  });

  let body: ReactNode;
  if (cashOut.data) {
    body = <Body cashOut={cashOut.data} />;
  } else if (cashOut.isPending) {
    body = (
      <div
        role="status"
        aria-label={t('cashOutStatus.loading')}
        className="grid gap-3 px-4 pt-1 lg:px-6"
      >
        <span className="h-32 rounded-card bg-soft" />
        <span className="h-40 rounded-card bg-soft" />
      </div>
    );
  } else if (isApiError(cashOut.error, 'NOT_FOUND')) {
    body = (
      <StateBlock
        icon={<SearchX size={28} aria-hidden="true" />}
        tone="neutral"
        title={t('cashOutStatus.notFoundTitle')}
      >
        <p className={stateText}>{t('cashOutStatus.notFound')}</p>
        <Link to="/wallet" className={stateButton}>
          {t('cashOutStatus.toWallet')}
        </Link>
      </StateBlock>
    );
  } else {
    body = (
      <StateBlock
        icon={<CircleAlert size={28} aria-hidden="true" />}
        tone="bad"
        title={t('cashOutStatus.errorTitle')}
      >
        <p className={stateText}>{t('cashOutStatus.error')}</p>
        <button type="button" onClick={() => void cashOut.refetch()} className={stateButton}>
          {t('common.tryAgain')}
        </button>
      </StateBlock>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('cashOutStatus.title')} fallback="/wallet" />
      {cashOut.data && (
        <OfflineBanner
          className="mx-4 mb-3 lg:mx-6"
          lead={t('offline.lead')}
          message={t('cashOutStatus.offline', { time: clock(cashOut.dataUpdatedAt) })}
        />
      )}
      {body}
    </div>
  );
}
