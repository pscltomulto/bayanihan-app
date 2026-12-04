import { useTranslation } from 'react-i18next';
import { points as format } from '@/tasks/format';
import type { Quote } from '@/tasks/types';

// Only what the quote returned; while it loads the amounts are placeholders.
export function FeeBox({ quote }: { quote: Quote | null }) {
  const { t } = useTranslation();
  return (
    <div
      role="list"
      aria-label={t('post.when.box')}
      aria-busy={!quote || undefined}
      className="mt-3 grid gap-2 rounded-card border border-line bg-card px-3 py-3 text-[0.9375rem]"
    >
      {(
        [
          ['held', quote && t('post.when.amount', { n: format(quote.points) })],
          ['fee', quote && t('post.when.feeAmount', { n: format(quote.fee) })],
          ['receives', quote && t('post.when.amount', { n: format(quote.worker_receives) })],
        ] as const
      ).map(([key, value]) => (
        <div role="listitem" key={key} className="flex items-baseline justify-between gap-3">
          <span className="text-muted">{t(`post.when.${key}`)}</span>
          <span className="font-bold tabular-nums">
            {value || (
              <span
                aria-hidden="true"
                className="inline-block h-4 w-20 animate-pulse rounded-full bg-soft align-middle"
              />
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
