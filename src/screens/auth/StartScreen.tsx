import { useMutation, useQueryClient } from '@tanstack/react-query';
import { IdCard, Phone, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import type { Me } from '@/api/types';
import { landingFor, returnPath } from '@/auth/guards';
import { meQuery, useMe } from '@/auth/session';
import { signOut } from '@/auth/signOut';
import { FormAlert } from '@/components/forms/FormAlert';
import { syncLanguageAfterSignIn } from '@/i18n';
import { AuthScreen, PrimaryButton, secondaryButton, Spinner } from './AuthScreen';

type Problem = 'failed' | 'outdated' | 'signOut';

export default function StartScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const client = useQueryClient();
  const navigate = useNavigate();
  const from = returnPath((useLocation().state as { from?: unknown } | null)?.from);
  const [problem, setProblem] = useState<Problem | null>(null);

  const accept = useMutation({
    mutationFn: async (user: Me) =>
      (
        await api<{ data: Me }>('/me/consents', {
          method: 'POST',
          body: {
            terms_version: user.consent.terms_version,
            privacy_version: user.consent.privacy_version,
          },
        })
      ).data,
    networkMode: 'always',
    onSuccess: async (user) => {
      // A GET /me sent before the answer would put the old consent back.
      await client.cancelQueries(meQuery);
      client.setQueryData(meQuery.queryKey, user);
      void syncLanguageAfterSignIn(user, client).catch(() => undefined);
      void navigate(from ?? landingFor(user), { replace: true });
    },
    onError: (error) =>
      setProblem(error instanceof ApiError && error.status === 422 ? 'outdated' : 'failed'),
  });

  const decline = useMutation({
    mutationFn: () => signOut(client),
    networkMode: 'always',
    onError: () => setProblem('signOut'),
  });

  const busy = accept.isPending || decline.isPending;
  const points = [
    { icon: Phone, text: t('consent.phone') },
    { icon: UserRound, text: t('consent.profile') },
    { icon: IdCard, text: t('consent.id') },
  ];

  return (
    <AuthScreen
      copy="consent"
      title={t('consent.title')}
      footer={
        <div className="flex flex-col lg:mt-2">
          <PrimaryButton
            type="button"
            disabled={busy || !me}
            onClick={() => {
              if (!me) return;
              setProblem(null);
              accept.mutate(me);
            }}
          >
            {accept.isPending ? (
              <>
                <Spinner />
                {t('consent.saving')}
              </>
            ) : (
              t('consent.agree')
            )}
          </PrimaryButton>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setProblem(null);
              decline.mutate();
            }}
            className={secondaryButton}
          >
            {t('consent.decline')}
          </button>
        </div>
      }
    >
      <p className="m-0 mb-4 text-[0.9375rem] text-muted">{t('consent.intro')}</p>
      <ul className="m-0 mb-2 grid list-none gap-3 p-0 text-[0.9375rem] leading-[1.4]">
        {points.map(({ icon: Icon, text }) => (
          <li key={text} className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3">
            <span className="grid size-9 place-items-center rounded-[10px] bg-pri-soft text-pri-ink">
              <Icon size={18} aria-hidden="true" />
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 mb-3 text-[0.8125rem] leading-[1.4] text-muted">
        <Trans
          i18nKey="consent.read"
          components={{
            terms: <Link to="/terms" className="font-semibold text-pri-ink underline" />,
            privacy: <Link to="/privacy" className="font-semibold text-pri-ink underline" />,
          }}
        />
      </p>
      {problem === 'failed' && (
        <FormAlert>
          <strong>{t('consent.failedLead')}</strong> {t('consent.failed')}
        </FormAlert>
      )}
      {problem === 'outdated' && (
        <FormAlert>
          {t('consent.outdated')}{' '}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center font-bold underline"
          >
            {t('consent.reload')}
          </button>
        </FormAlert>
      )}
      {problem === 'signOut' && <FormAlert>{t('consent.signOutFailed')}</FormAlert>}
    </AuthScreen>
  );
}
