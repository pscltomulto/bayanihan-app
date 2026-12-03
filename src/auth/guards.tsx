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
  const { pathname } = useLocation();
  if (session.kind === 'signed-out') {
    return <Navigate to={session.expired ? '/sign-in?expired=1' : '/welcome'} replace />;
  }
  // Every write is refused until the Terms and Privacy notice are accepted.
  if (session.kind === 'signed-in' && session.me?.consent.required && pathname !== '/start') {
    return <Navigate to="/start" replace />;
  }
  return <Outlet />;
}

export function RequireConsentPending() {
  const session = useSession();
  if (session.kind === 'signed-in' && session.me && !session.me.consent.required) {
    return <Navigate to={landingFor(session.me)} replace />;
  }
  return <Outlet />;
}

export function RequireGuest() {
  const session = useSession();
  if (session.kind === 'signed-in') return <Landing />;
  return <Outlet />;
}
