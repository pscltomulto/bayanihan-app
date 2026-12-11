import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import type { Me } from '@/api/types';
import { meQuery, useMe } from '@/auth/session';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { draftsPersist, type Draft, type DraftPhoto, type Step } from '@/post/draft';
import { changesPost } from '@/post/posting';
import { peekPosted, takePosted } from '@/post/sending';
import { useDraft } from '@/post/useDraft';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { categoriesQuery } from '@/screens/profile/lists';
import type { PosterTask } from '@/tasks/types';
import { Blocked } from './Blocked';
import { Posted } from './Posted';
import { ResumeSheet } from './ResumeSheet';
import { Review } from './Review';
import { StepWhat, type WhatErrors } from './StepWhat';
import { StepWhen, type WhenErrors } from './StepWhen';
import { StepWhere, type WhereErrors } from './StepWhere';

function Bar({
  step,
  title,
  status,
  onClose,
  headingRef,
}: {
  step: Step | null;
  title?: string;
  status?: ReactNode;
  onClose?: () => void;
  headingRef?: RefObject<HTMLHeadingElement | null>;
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
        ref={headingRef}
        tabIndex={-1}
        className="m-0 flex-1 pl-2 text-[1.25rem] leading-tight font-bold focus:outline-none"
      >
        {n ? (
          <>
            <span aria-hidden="true">{t('post.title')}</span>
            <span className="sr-only">{`${t('post.title')}${t('post.stepOf', { step: n })}`}</span>
          </>
        ) : (
          (title ?? t('post.title'))
        )}
      </h1>
      {status}
    </div>
  );
}

type ServerErrors = { what?: WhatErrors; where?: WhereErrors; when?: WhenErrors };

const whatFields = ['category', 'title', 'description'] as const;

// Which step a refusal from posting belongs to, and what it marks there.
function routeRefusal(error: ApiError): { step: 1 | 2 | 3; errors: ServerErrors } | null {
  const fields = Object.keys(error.errors);
  if (error.code === 'CONTENT_BLOCKED') {
    const blocked = (error.errors.fields as string[] | undefined) ?? [];
    const what: WhatErrors = {};
    for (const key of whatFields) if (blocked.includes(key)) what[key] = 'blocked';
    return { step: Object.keys(what).length > 0 ? 1 : 2, errors: { what } };
  }
  if (error.code === 'OUTSIDE_SERVICE_AREA')
    return { step: 2, errors: { where: { spot: 'outside' } } };
  if (error.code === 'POINTS_OVER_TIER_LIMIT') {
    return {
      step: 3,
      errors: { when: { points: 'over', max: Number(error.errors.max) || undefined } },
    };
  }
  if (error.status !== 422) return null;
  const what: WhatErrors = {};
  for (const key of whatFields) if (fields.includes(key)) what[key] = 'short';
  if (Object.keys(what).length > 0) return { step: 1, errors: { what } };
  if (
    fields.some((key) =>
      ['lat', 'lng', 'location_source', 'landmark', 'address_text'].includes(key),
    )
  ) {
    return { step: 2, errors: {} };
  }
  const when: WhenErrors = {};
  if (fields.includes('points')) when.points = 'min';
  if (fields.includes('deadline_at')) when.deadline = 'range';
  return { step: 3, errors: { when } };
}

function Flow({ me }: { me: Me }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { state } = useLocation() as { state: { resume?: boolean } | null };
  const draft = useDraft(me.ulid, { resume: !!state?.resume });
  const categories = useQuery(categoriesQuery(me.language));
  const [server, setServer] = useState<ServerErrors>({});
  const [posted, setPosted] = useState<{ task: PosterTask; photos: DraftPhoto[] } | null>(
    () => peekPosted(me.ulid) ?? null,
  );
  useEffect(() => {
    if (posted) takePosted(me.ulid);
  }, [posted, me.ulid]);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const label = (key: string | null) =>
    categories.data?.find((category) => category.key === key)?.label ?? null;

  const close = async () => {
    await draft.flush();
    const toast: ToastState = { toast: t('post.closedToast') };
    void navigate('/', { state: toast });
  };

  const change = (patch: Partial<Draft>) => {
    draft.update(changesPost(patch) ? { ...patch, key: null } : patch);
    setServer((current) => ({
      what: Object.fromEntries(
        Object.entries(current.what ?? {}).filter(([key]) => !(key in patch)),
      ),
      where: 'spot' in patch ? {} : current.where,
      when: {
        ...current.when,
        ...('points' in patch ? { points: undefined, max: undefined } : {}),
        ...('deadline' in patch ? { deadline: undefined } : {}),
      },
    }));
  };

  const refused = async (error: ApiError) => {
    const route = routeRefusal(error);
    if (route) {
      setServer(route.errors);
      draft.update({ step: route.step });
      return;
    }
    // The account changed meanwhile (review, suspension): the check shows its screen; the draft stays.
    await draft.flush();
    await client.refetchQueries({ queryKey: ['post-check'] });
  };

  const done = async (task: PosterTask) => {
    setPosted(takePosted(me.ulid) ?? { task, photos: draft.draft.photos });
    await draft.discard();
    void client.invalidateQueries({ queryKey: ['quote'] });
    void client.invalidateQueries({ queryKey: ['wallet'] });
  };

  if (posted) {
    return (
      <>
        <Bar step={null} title={t('post.done.bar')} />
        <Posted task={posted.task} photos={posted.photos} />
      </>
    );
  }
  if (!draft.loaded) return <Bar step={null} />;
  const step = draft.draft.step;

  return (
    <>
      <Bar
        step={step}
        title={step === 'review' ? t('post.review.heading') : undefined}
        onClose={() => void close()}
        headingRef={heading}
        status={
          <span className="text-[0.8125rem] font-semibold text-muted" aria-live="polite">
            {!draftsPersist() ? t('post.notSaved') : draft.saved ? t('post.saved') : ''}
          </span>
        }
      />
      <OfflineBanner
        lead={t('offline.lead')}
        message={
          step === 3
            ? t('post.when.offlineBanner')
            : step === 'review'
              ? t('post.review.offlineBanner')
              : t('post.offline')
        }
      />
      <div className="px-4 pb-6">
        {step === 1 && (
          <StepWhat
            draft={draft.draft}
            language={me.language}
            errors={server.what}
            onChange={change}
            onNext={() => draft.update({ step: 2 })}
          />
        )}
        {step === 2 && (
          <StepWhere
            draft={draft.draft}
            errors={server.where}
            onChange={change}
            onNext={() => draft.update({ step: 3 })}
            onLater={() => void close()}
          />
        )}
        {step === 3 && (
          <StepWhen
            draft={draft.draft}
            tier={me.tier}
            errors={server.when}
            onChange={change}
            onNext={() => draft.update({ step: 'review' })}
          />
        )}
        {step === 'review' && (
          <Review
            draft={draft.draft}
            language={me.language}
            update={draft.update}
            flush={draft.flush}
            onEdit={(next) => draft.update({ step: next })}
            onPosted={(task) => void done(task)}
            onRefused={(error) => void refused(error)}
          />
        )}
      </div>
      {draft.waiting && (
        <ResumeSheet
          draft={draft.waiting}
          category={label(draft.waiting.category)}
          onContinue={draft.resume}
          onDiscard={() => void draft.discard()}
          returnFocusTo={heading}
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
