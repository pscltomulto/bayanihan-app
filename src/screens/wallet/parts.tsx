import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { points } from '@/tasks/format';
import type { Wallet } from '@/tasks/types';
import { rowLink } from '@/wallet/queries';
import type { HistoryRow } from '@/wallet/types';

const zone = 'Asia/Manila';

export function weekdayDay(value: string | number) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: zone,
  })
    .format(new Date(value))
    .replace(',', '');
}

export function weekdayDayTime(value: string | number) {
  return `${weekdayDay(value)}, ${clock(value)}`;
}

// The next Manila midnight: the once-a-day cash-out counts Manila days.
export function nextManilaDay(now = Date.now()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(now);
  return Date.parse(`${day}T00:00:00+08:00`) + 24 * 3_600_000;
}

export function signed(value: number) {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${points(Math.abs(value))}`;
}

export function peso(value: number) {
  return `₱${points(value)}`;
}

export const card = 'rounded-card border border-line bg-card px-3 py-3';

export function BalanceCard({ wallet }: { wallet: Wallet }) {
  const { t } = useTranslation();
  const line = 'flex items-baseline justify-between gap-3 py-1 text-[0.9375rem]';
  return (
    <section aria-labelledby="balance" className={cn(card, 'px-4 py-4')}>
      <h2 id="balance" className="m-0 text-[0.875rem] font-semibold text-muted">
        {t('wallet.available')}
      </h2>
      <p className="m-0 mt-1 text-[2rem] leading-9 font-bold tabular-nums">
        {t('wallet.pts', { n: points(wallet.available) })}
      </p>
      <p className="m-0 text-[0.9375rem] text-muted tabular-nums">{peso(wallet.available)}</p>
      <dl className="m-0 mt-3 border-t border-line pt-2">
        <div className={line}>
          <dt>{t('wallet.held')}</dt>
          <dd className="m-0 font-semibold tabular-nums">
            {t('wallet.ptsPeso', { n: points(wallet.locked) })}
          </dd>
        </div>
        <div className={line}>
          <dt>{t('wallet.cashingOut')}</dt>
          <dd className="m-0 font-semibold tabular-nums">
            {t('wallet.ptsPeso', { n: points(wallet.pending_cash_out) })}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function Notice({
  title,
  children,
  tone = 'neutral',
  icon,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  tone?: 'neutral' | 'warn' | 'bad' | 'ok';
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: 'border-line bg-soft text-fg',
    warn: 'border-warn bg-warn-soft text-warn-ink',
    bad: 'border-bad bg-bad-soft text-bad-ink',
    ok: 'border-ok bg-ok-soft text-ok-ink',
  };
  return (
    <section className={cn('rounded-card border px-3 py-3', tones[tone], className)}>
      <h3 className="m-0 flex items-start gap-2 text-[0.9375rem] font-bold">
        {icon}
        <span>{title}</span>
      </h3>
      {children && <div className="m-0 mt-1 text-[0.875rem]">{children}</div>}
      {action}
    </section>
  );
}

export const noticeAction =
  'mt-2 inline-flex min-h-11 items-center rounded-control border border-current px-3 text-[0.875rem] font-bold';

function Buckets({ row }: { row: HistoryRow }) {
  const { t } = useTranslation();
  const { locked, pending_cash_out: pending } = row.buckets;
  if (locked !== 0) {
    return <>{t('history.held', { sign: locked > 0 ? '+' : '−', n: points(Math.abs(locked)) })}</>;
  }
  if (pending !== 0) {
    return (
      <>{t('history.cashing', { sign: pending > 0 ? '+' : '−', n: points(Math.abs(pending)) })}</>
    );
  }
  return <>{peso(Math.abs(row.amount))}</>;
}

export function HistoryItem({ row }: { row: HistoryRow }) {
  const { t } = useTranslation();
  const to = rowLink(row);
  const sub = [row.task?.title, weekdayDay(row.created_at)].filter(Boolean).join(' · ');
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t(`history.kind.${row.kind}`)}</span>
        <span className="block truncate text-[0.8125rem] text-muted">{sub}</span>
      </span>
      <span className="flex-none text-right tabular-nums">
        <span
          className={cn('block font-bold', row.amount > 0 && 'text-ok-ink')}
          data-amount={row.amount}
        >
          {t('wallet.pts', { n: signed(row.amount) })}
        </span>
        <span className="block text-[0.8125rem] text-muted">
          <Buckets row={row} /> · {clock(row.created_at)}
        </span>
      </span>
      {to && <ChevronRight size={18} aria-hidden="true" className="flex-none text-muted" />}
    </>
  );
  const rowClass = 'flex min-h-16 items-center gap-3 border-b border-line py-2.5 text-fg';
  return (
    <li>
      {to ? (
        <Link to={to} className={rowClass}>
          {body}
        </Link>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
    </li>
  );
}

export function WalletSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-3 px-4 pt-1 lg:px-6">
      <span className="h-36 rounded-card bg-soft" />
      <span className="h-12 rounded-control bg-soft" />
      <span className="h-16 rounded-card bg-soft" />
      <span className="h-16 rounded-card bg-soft" />
    </div>
  );
}
