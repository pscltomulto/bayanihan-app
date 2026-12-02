import { Navigate, Outlet } from 'react-router';
import { useSession } from './session';

export function RequireAuth() {
  const session = useSession();
  if (session.kind === 'signed-out') {
    return <Navigate to={session.expired ? '/sign-in?expired=1' : '/welcome'} replace />;
  }
  return <Outlet />;
}

export function RequireGuest() {
  const session = useSession();
  if (session.kind === 'signed-in') return <Navigate to="/" replace />;
  return <Outlet />;
}
