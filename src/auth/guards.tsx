import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { Me } from '@/api/types';
import { useSession } from './session';

let landing: string | null = null;

export function landingFor(user: Me) {
  if (user.consent.required) return '/start';
  return user.missing.length > 0 ? '/first-run' : '/';
}

// Where a fresh sign-in goes; the guest guard performs the move once the session is in place.
export function landAfterSignIn(path: string) {
  landing = path;
}

function Landing() {
  const [to] = useState(() => landing ?? '/');
  useEffect(() => {
    landing = null;
  }, []);
  return <Navigate to={to} replace />;
}

export function RequireAuth() {
  const session = useSession();
  const { pathname, search } = useLocation();
  if (session.kind === 'signed-out') {
    return <Navigate to={session.expired ? '/sign-in?expired=1' : '/welcome'} replace />;
  }
  // Every write is refused until the Terms and Privacy notice are accepted.
  if (session.kind === 'signed-in' && session.me?.consent.required && pathname !== '/start') {
    return <Navigate to="/start" replace state={{ from: pathname + search }} />;
  }
  return <Outlet />;
}

// Only a path inside the app: browsers read '//host' and '/\host' as another site, and drop tabs and newlines first.
export function returnPath(from: unknown) {
  if (typeof from !== 'string' || !/^\/(?![/\\])/.test(from) || from.startsWith('/start')) {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(from)) return null;
  return new URL(from, window.location.origin).origin === window.location.origin ? from : null;
}

export function RequireConsentPending() {
  const session = useSession();
  const location = useLocation();
  if (session.kind === 'signed-in' && session.me && !session.me.consent.required) {
    const from = returnPath((location.state as { from?: unknown } | null)?.from);
    return <Navigate to={from ?? landingFor(session.me)} replace />;
  }
  return <Outlet />;
}

export function RequireGuest() {
  const session = useSession();
  if (session.kind === 'signed-in') return <Landing />;
  return <Outlet />;
}
