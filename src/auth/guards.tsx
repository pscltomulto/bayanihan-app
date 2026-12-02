import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router';
import { useSession } from './session';

let landing: string | null = null;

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
  if (session.kind === 'signed-out') {
    return <Navigate to={session.expired ? '/sign-in?expired=1' : '/welcome'} replace />;
  }
  return <Outlet />;
}

export function RequireGuest() {
  const session = useSession();
  if (session.kind === 'signed-in') return <Landing />;
  return <Outlet />;
}
