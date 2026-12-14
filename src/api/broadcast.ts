import { getCsrfToken, renewCsrfToken } from './csrf';
import { errorFromResponse, networkError } from './errors';
import { sessionEnded } from './session';

// Channel auth lives outside /api/v1 (Laravel's broadcasting route), on the same API origin.
export function apiRoot() {
  return `${import.meta.env.VITE_API_URL}/api`;
}

async function send(socketId: string, channelName: string, token: string) {
  try {
    return await fetch(`${apiRoot()}/broadcasting/auth`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-CSRF-TOKEN': token,
      },
      body: JSON.stringify({ socket_id: socketId, channel_name: channelName }),
    });
  } catch {
    throw networkError();
  }
}

// The session cookie and the CSRF token prove who is asking; the API decides who may listen.
export async function authorizeChannel(socketId: string, channelName: string) {
  let response = await send(socketId, channelName, await getCsrfToken());
  // A 419 is refused before any work is done, so one retry with a fresh token is safe.
  if (response.status === 419) response = await send(socketId, channelName, await renewCsrfToken());
  const body: unknown = await response.json().catch(() => null);
  if (response.ok && typeof (body as { auth?: unknown } | null)?.auth === 'string') {
    return { auth: (body as { auth: string }).auth };
  }
  if (response.status === 401) await sessionEnded();
  throw errorFromResponse(
    response.ok ? 500 : response.status,
    body,
    response.headers.get('Retry-After'),
  );
}
