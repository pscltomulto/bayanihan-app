import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { onUnauthenticated } from '@/api/client';
import { FirstScreen, type FirstScreenState } from '@/components/shell/useScreen';
import { rememberSignedIn } from './keep';
import { meQuery, useSession } from './session';

export function AuthRoot() {
  const client = useQueryClient();
  const session = useSession();
  const { t } = useTranslation();
  const firstScreen = useRef<FirstScreenState>({ key: null, moved: false });

  useEffect(
    () =>
      onUnauthenticated(() => {
        if (!client.getQueryData(meQuery.queryKey)) return;
        client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
        client.setQueryData(meQuery.queryKey, null);
      }),
    [client],
  );

  const signedIn = session.kind === 'signed-in' && session.me !== undefined;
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
