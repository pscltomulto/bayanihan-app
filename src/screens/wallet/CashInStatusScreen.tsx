import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, SearchX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { cn } from '@/lib/utils';
import { points } from '@/tasks/format';
import { cashInQuery, errorStreak, pollAfterError } from '@/wallet/queries';
import type { CashInStatus } from '@/wallet/types';
import { pollEvery } from './CashInCards';
import { card, weekdayDayTime } from './parts';

const tones: Record<CashInStatus, string> = {
  pending: 'bg-warn-soft text-warn-ink',
  paid: 'bg-ok-soft text-ok-ink',
  failed: 'bg-bad-soft text-bad-ink',
  expired: 'bg-soft text-fg',
};

export default function CashInStatusScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const [startedAt] = useState(Date.now);
  const client = useQueryClient();
  const [streak] = useState(() =>
    errorStreak(client.getQueryState(cashInQuery(ulid).queryKey)?.errorUpdateCount),
  );
  const cashIn = useQuery({
    ...cashInQuery(ulid),
    refetchInterval: (query) => {
      const errors = streak(query.state);
      return query.state.error
        ? pollAfterError(query.state.error, errors)
        : pollEvery(query.state.data, startedAt);
    },
  });

  let body: ReactNode;
  const data = cashIn.data;
  if (data) {
    const channel = t(`cashIn.${data.channel}`);
    body = (
      <div className="px-4 pb-6 lg:px-6">
        <section className={card} aria-label={t('cashIn.statusTitle')}>
          <p className="m-0 text-[2rem] leading-tight font-bold tabular-nums">
            {t('cashIn.amountValue', { n: points(data.points) })}
          </p>
          <p className="m-0 mt-1 text-[0.9375rem] text-muted">
            {data.status === 'paid' && data.paid_at
              ? t('cashIn.paidAt', { when: weekdayDayTime(data.paid_at) })
              : weekdayDayTime(data.created_at)}
          </p>
          <span
            className={cn(
              'mt-2 inline-block rounded-full px-2.5 py-0.5 text-[0.8125rem] font-bold',
              tones[data.status],
            )}
          >
            {t(`cashIn.status.${data.status}`, { channel })}
          </span>
        </section>
      </div>
    );
  } else if (cashIn.isPending) {
    body = (
      <div
        role="status"
        aria-label={t('wallet.loading')}
        className="mx-4 h-32 rounded-card bg-soft lg:mx-6"
      />
    );
  } else if (isApiError(cashIn.error, 'NOT_FOUND')) {
    body = (
      <StateBlock
        icon={<SearchX size={28} aria-hidden="true" />}
        tone="neutral"
        title={t('cashIn.notFoundTitle')}
      >
        <p className={stateText}>{t('cashIn.notFound')}</p>
        <Link to="/wallet" className={stateButton}>
          {t('cashIn.toWallet')}
        </Link>
      </StateBlock>
    );
  } else {
    body = (
      <StateBlock
        icon={<CircleAlert size={28} aria-hidden="true" />}
        tone="bad"
        title={t('wallet.errorTitle')}
      >
        <p className={stateText}>{t('wallet.error')}</p>
        <button type="button" onClick={() => void cashIn.refetch()} className={stateButton}>
          {t('common.tryAgain')}
        </button>
      </StateBlock>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('cashIn.statusTitle')} fallback="/wallet/history" />
      {body}
    </div>
  );
}
