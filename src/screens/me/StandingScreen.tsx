import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { meQuery, useMe } from '@/auth/session';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { noticesQuery } from '@/notifications/queries';
import { weekdayDate } from '@/tasks/format';
import { band } from './MeCards';

const bandText = { good: 'standing.good', fair: 'standing.fair', low: 'standing.low' } as const;

const rules = [
  ['+2', 'standing.ruleFinish'],
  ['−10', 'standing.ruleDropout'],
  ['−10', 'standing.ruleCancel'],
  ['−10', 'standing.ruleAgreement'],
] as const;

// Gains are silent and the API keeps no history (gap 9), nor a filter by kind (gap N14): the latest
// drop is the newest standing_lowered notice, looked for page by page up to this many pages.
const searchPages = 10;

export default function StandingScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const notices = useInfiniteQuery({ ...noticesQuery('all'), enabled: !!me });
  const shownAt = useQuery(meQuery).dataUpdatedAt;
  const meterId = useId();
  const rulesId = useId();
  const latestId = useId();
  const drop = notices.data?.pages
    .flatMap((page) => page.data)
    .find((notice) => notice.kind === 'standing_lowered');
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = notices;
  const pages = notices.data?.pages.length ?? 0;
  useEffect(() => {
    if (!drop && hasNextPage && !isFetchingNextPage && !isError && pages < searchPages) {
      void fetchNextPage();
    }
  }, [drop, hasNextPage, isFetchingNextPage, isError, pages, fetchNextPage]);
  if (!me) return <SubBar title={t('meHub.standing')} fallback="/me" />;

  const value = me.stats.standing;
  const level = band(value);
  const word = t(`me.${level}`);

  return (
    <div className="mx-auto w-full max-w-[600px] lg:max-w-[720px] lg:px-2">
      <SubBar title={t('meHub.standing')} fallback="/me" />
      <OfflineBanner
        lead={t('offline.lead')}
        message={t('standing.offline', { time: clock(shownAt) })}
      />
      <div className="grid gap-5 px-4 pb-6 lg:px-6">
        <section className="rounded-card border border-line bg-card p-4">
          <p id={meterId} className="m-0 text-[0.875rem] font-semibold text-muted">
            {t('standing.yours')}
          </p>
          <p className="m-0 mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[1.75rem] leading-tight font-extrabold tabular-nums">
              {t('standing.value', { value })}
            </span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[0.8125rem] font-bold',
                level === 'good' && 'bg-ok-soft text-ok-ink',
                level === 'fair' && 'bg-warn-soft text-warn-ink',
                level === 'low' && 'bg-bad-soft text-bad-ink',
              )}
            >
              {word}
            </span>
          </p>
          <div
            role="meter"
            aria-labelledby={meterId}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={value}
            aria-valuetext={`${t('standing.value', { value })}, ${word}`}
            className="mt-3 h-2 overflow-hidden rounded-full bg-line"
          >
            <div
              className={cn(
                'h-full rounded-full',
                level === 'good' && 'bg-ok',
                level === 'fair' && 'bg-warn',
                level === 'low' && 'bg-bad',
              )}
              style={{ width: `${value}%` }}
            />
          </div>
          <p
            aria-label={t('standing.scale')}
            className="m-0 mt-1.5 flex flex-wrap justify-between gap-x-3 text-[0.75rem] text-muted"
          >
            <span>{t('standing.scaleLow')}</span>
            <span>{t('standing.scaleFair')}</span>
            <span>{t('standing.scaleGood')}</span>
          </p>
          <p className="m-0 mt-3 text-[0.875rem] text-muted">{t('standing.onlyYou')}</p>
        </section>

        <section aria-labelledby={rulesId}>
          <h2 id={rulesId} className="m-0 mb-1.5 px-1 text-[0.8125rem] font-bold text-muted">
            {t('standing.rules')}
          </h2>
          <ul className="m-0 list-none divide-y divide-line rounded-card border border-line bg-card p-0">
            {rules.map(([change, key]) => (
              <li key={key} className="flex items-start gap-3 px-3 py-2.5 text-[0.9375rem]">
                <span
                  className={cn(
                    'w-9 flex-none font-bold tabular-nums',
                    change.startsWith('+') ? 'text-ok-ink' : 'text-bad-ink',
                  )}
                >
                  {change}
                </span>
                <span className="min-w-0 wrap-anywhere">{t(key)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby={latestId}>
          <h2 id={latestId} className="m-0 mb-1.5 px-1 text-[0.8125rem] font-bold text-muted">
            {t('standing.latest')}
          </h2>
          <div className="rounded-card border border-line bg-card px-3 py-2.5 text-[0.9375rem]">
            {drop ? (
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-semibold">
                    {drop.reason === 'poster_cancelled'
                      ? t('standing.poster_cancelled')
                      : t('standing.worker_dropout')}
                  </span>
                  <span className="block text-[0.8125rem] text-muted">
                    {weekdayDate(drop.created_at)}, {clock(drop.created_at)}
                  </span>
                </span>
                <span className="flex-none text-right">
                  <span className="block font-bold text-bad-ink">
                    <span aria-hidden="true">{t('standing.drop')}</span>
                    <span className="sr-only">{t('standing.dropLabel')}</span>
                  </span>
                  {drop.standing !== null && (
                    <span className="block text-[0.8125rem] text-muted">
                      {t('standing.now', { value: drop.standing })}
                    </span>
                  )}
                </span>
              </div>
            ) : (
              <p className="m-0 text-muted">{t('standing.noDrops')}</p>
            )}
          </div>
        </section>

        <p className="m-0 text-[0.9375rem]">{t(bandText[level])}</p>
      </div>
    </div>
  );
}
