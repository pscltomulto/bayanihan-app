import { useQuery } from '@tanstack/react-query';
import { CircleAlert, Clock } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { useMe } from '@/auth/session';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { loadDraft } from '@/post/draft';
import { points as format } from '@/tasks/format';
import type { Wallet } from '@/tasks/types';

// The hand-off from step 3's "Add N pts". Paying itself is the Wallet's add-points flow (U7).
export function AddPoints({ amount }: { amount: number }) {
  const { t } = useTranslation();
  const me = useMe();
  const wallet = useQuery({
    queryKey: ['wallet'],
    queryFn: async ({ signal }) => (await api<{ data: Wallet }>('/wallet', { signal })).data,
    retry: false,
  });
  const draft = useQuery({
    queryKey: ['draft-title', me?.ulid],
    queryFn: async () => (await loadDraft(me!.ulid).catch(() => undefined))?.title ?? '',
    enabled: !!me,
    gcTime: 0,
  });
  const resume = { resume: true };
  const kept: ToastState = { toast: t('post.closedToast') };

  if (wallet.isPending) return null;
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

  const { cash_in: cashIn, available } = wallet.data;
  if (!cashIn.allowed) {
    const notLive = cashIn.blocked_reason === 'payments_not_live';
    return (
      <StateBlock
        icon={<Clock size={28} aria-hidden="true" />}
        tone="neutral"
        title={notLive ? t('addPoints.closedTitle') : t('addPoints.blocked')}
      >
        <p className={stateText}>
          {notLive
            ? t('addPoints.notLive', { available: format(available) })
            : t('addPoints.blockedBody', { available: format(available) })}
        </p>
        <Link to="/post" state={resume} className={stateButton}>
          {t('addPoints.lower')}
        </Link>
        <Link to="/" state={kept} className={stateOutline}>
          {t('addPoints.keep')}
        </Link>
      </StateBlock>
    );
  }

  return (
    <div className="px-4 pt-1 lg:px-6">
      <h2 className="m-0 text-section">{t('addPoints.title')}</h2>
      {draft.isSuccess && (
        <p className="m-0 mt-2 text-[0.9375rem]">
          {draft.data ? (
            <Trans
              i18nKey="addPoints.forTask"
              values={{ title: draft.data, n: format(amount) }}
              components={{ b: <b className="wrap-anywhere" /> }}
            />
          ) : (
            t('addPoints.forTaskNoTitle', { n: format(amount) })
          )}
        </p>
      )}
      <p className="m-0 mt-4 text-[0.875rem] font-semibold">{t('addPoints.amount')}</p>
      <p className="m-0 mt-1 text-[1.375rem] font-bold tabular-nums">
        {t('addPoints.value', { n: format(amount) })}
      </p>
      <p className="m-0 mt-1 text-[0.8125rem] text-muted">{t('addPoints.providerFee')}</p>
      <p className="m-0 mt-3 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
        {t('addPoints.soon')}
      </p>
      <Link to="/post" state={resume} className={stateButton}>
        {t('addPoints.back')}
      </Link>
    </div>
  );
}
