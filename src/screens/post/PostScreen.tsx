import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { api } from '@/api/client';
import type { Me } from '@/api/types';
import { meQuery, useMe } from '@/auth/session';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { draftsPersist, type Step } from '@/post/draft';
import { useDraft } from '@/post/useDraft';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { categoriesQuery } from '@/screens/profile/lists';
import { Blocked } from './Blocked';
import { ResumeSheet } from './ResumeSheet';
import { StepWhat } from './StepWhat';
import { StepWhen } from './StepWhen';
import { StepWhere } from './StepWhere';

function Bar({
  step,
  status,
  onClose,
}: {
  step: Step | null;
  status?: ReactNode;
  onClose?: () => void;
}) {
  const { t } = useTranslation();
  const n = step === 'review' ? null : step;
  return (
    <div className="flex min-h-14 items-center gap-1 pt-[calc(0.5rem+env(safe-area-inset-top))] pr-4 pb-1 pl-2 lg:pt-[calc(0.75rem+env(safe-area-inset-top))]">
      {onClose && (
        <button
          type="button"
          aria-label={t('post.close')}
          onClick={onClose}
          className="grid size-11 flex-none place-items-center rounded-full text-fg"
        >
          <X size={22} aria-hidden="true" />
        </button>
      )}
      <h1
        tabIndex={-1}
        className="m-0 flex-1 pl-2 text-[1.25rem] leading-tight font-bold focus:outline-none"
      >
        {n ? (
          <>
            <span aria-hidden="true">{t('post.title')}</span>
            <span className="sr-only">{`${t('post.title')}${t('post.stepOf', { step: n })}`}</span>
          </>
        ) : (
          t('post.title')
        )}
      </h1>
      {status}
    </div>
  );
}

function Flow({ me }: { me: Me }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { resume?: boolean } | null };
  const draft = useDraft(me.ulid, { resume: !!state?.resume });
  const categories = useQuery(categoriesQuery(me.language));
  const label = (key: string | null) =>
    categories.data?.find((category) => category.key === key)?.label ?? null;

  const close = async () => {
    await draft.flush();
    const toast: ToastState = { toast: t('post.closedToast') };
    void navigate('/', { state: toast });
  };

  if (!draft.loaded) return <Bar step={null} />;
  const step = draft.draft.step;

  return (
    <>
      <Bar
        step={step}
        onClose={() => void close()}
        status={
          <span className="text-[0.8125rem] font-semibold text-muted" aria-live="polite">
            {!draftsPersist() ? t('post.notSaved') : draft.saved ? t('post.saved') : ''}
          </span>
        }
      />
      <OfflineBanner
        lead={t('offline.lead')}
        message={step === 3 ? t('post.when.offlineBanner') : t('post.offline')}
      />
      <div className="px-4 pb-6">
        {step === 1 && (
          <StepWhat
            draft={draft.draft}
            language={me.language}
            onChange={draft.update}
            onNext={() => draft.update({ step: 2 })}
          />
        )}
        {step === 2 && (
          <StepWhere
            draft={draft.draft}
            onChange={draft.update}
            onNext={() => draft.update({ step: 3 })}
            onLater={() => void close()}
          />
        )}
        {step === 3 && (
          <StepWhen
            draft={draft.draft}
            tier={me.tier}
            onChange={draft.update}
            onNext={() => draft.update({ step: 'review' })}
          />
        )}
        {step === 'review' && <h2 className="m-0 text-section">{t('post.review.heading')}</h2>}
      </div>
      {draft.waiting && (
        <ResumeSheet
          draft={draft.waiting}
          category={label(draft.waiting.category)}
          onContinue={draft.resume}
          onDiscard={() => void draft.discard()}
        />
      )}
    </>
  );
}

export default function PostScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const client = useQueryClient();
  const online = useOnlineStatus();
  // The form opens only after a fresh look at the account; offline, the last known one is used.
  const check = useQuery({
    queryKey: ['post-check'],
    queryFn: async () => {
      const fresh = (await api<{ data: Me }>('/me')).data;
      client.setQueryData(meQuery.queryKey, fresh);
      return fresh;
    },
    enabled: online,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });

  const shell = 'mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2';
  if (!me) return null;
  // A known block shows at once; the fresh check below can still lift it or add one.
  const known = check.data ?? me;
  if (!known.can_post) {
    return (
      <div className={shell}>
        <Bar step={null} />
        <Blocked me={known} />
      </div>
    );
  }
  if (online && check.isError && !check.isFetching) {
    return (
      <div className={shell}>
        <Bar step={null} />
        <StateBlock
          icon={<CircleAlert size={28} aria-hidden="true" />}
          tone="bad"
          title={t('post.errorTitle')}
        >
          <p className={stateText}>{t('post.error')}</p>
          <button type="button" onClick={() => void check.refetch()} className={stateButton}>
            {t('common.tryAgain')}
          </button>
        </StateBlock>
      </div>
    );
  }
  if (online && !check.data) {
    return (
      <div className={shell}>
        <Bar step={null} />
        <p role="status" className="m-0 px-4 pt-4 text-[0.9375rem] text-muted">
          {t('post.checking')}
        </p>
      </div>
    );
  }
  const account = check.data ?? me;
  return (
    <div className={shell}>
      {account.can_post ? (
        <Flow me={account} />
      ) : (
        <>
          <Bar step={null} />
          <Blocked me={account} />
        </>
      )}
    </div>
  );
}
