import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { onConsentRequired, onUnauthenticated } from '@/api/client';
import type { Me } from '@/api/types';
import { forgetPosting, postingAs } from '@/post/sending';
import { forgetReports } from '@/trust/reported';
import { forgetUploads } from '@/post/uploads';
import { forgetPosition } from '@/tasks/feed';
import { FirstScreen, type FirstScreenState } from '@/components/shell/useScreen';
import { watchAccount } from './crossTab';
import { rememberSignedIn } from './keep';
import { meQuery, useSession } from './session';
import { forgetVisit } from './visit';

export function AuthRoot() {
  const client = useQueryClient();
  const session = useSession();
  const { t } = useTranslation();
  const firstScreen = useRef<FirstScreenState>({ key: null, moved: false });

  useEffect(
    () =>
      onUnauthenticated(() => {
        forgetVisit();
        forgetPosition();
        forgetPosting();
        forgetUploads();
        forgetReports();
        if (!client.getQueryData(meQuery.queryKey)) return;
        client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
        client.setQueryData(meQuery.queryKey, null);
      }),
    [client],
  );

  useEffect(() => watchAccount(client), [client]);

  useEffect(
    () =>
      onConsentRequired(() => {
        client.setQueryData<Me | null>(meQuery.queryKey, (me) =>
          me ? { ...me, consent: { ...me.consent, required: true } } : me,
        );
        void client.invalidateQueries({ queryKey: meQuery.queryKey });
      }),
    [client],
  );

  const signedIn = session.kind === 'signed-in' && session.me !== undefined;
  const owner = session.kind === 'signed-in' ? (session.me?.ulid ?? null) : null;
  useEffect(() => {
    if (owner) postingAs(owner);
  }, [owner]);
  useEffect(() => {
    if (signedIn) rememberSignedIn();
  }, [signedIn]);

  if (session.kind === 'booting') {
    return (
      <p role="status" className="sr-only">
        {t('boot.loading')}
      </p>
    );
  }
  return (
    <FirstScreen.Provider value={firstScreen}>
      <Outlet />
    </FirstScreen.Provider>
  );
}
