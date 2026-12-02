import { apiBase } from './config';
import { errorFromResponse, networkError } from './errors';

let token: string | null = null;
let pending: Promise<string> | null = null;
// Bumped on every reset, so a request started before it can't write its older token back.
let generation = 0;

async function fetchToken() {
  let response: Response;
  try {
    response = await fetch(`${apiBase()}/auth/csrf`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw networkError();
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok)
    throw errorFromResponse(response.status, body, response.headers.get('Retry-After'));
  const value = (body as { data?: { csrf_token?: unknown } } | null)?.data?.csrf_token;
  if (typeof value !== 'string') throw errorFromResponse(500, null, null);
  return value;
}

export function getCsrfToken(): Promise<string> {
  if (token !== null) return Promise.resolve(token);
  if (pending) return pending;
  const mine = generation;
  const request = fetchToken().then(
    (value) => {
      if (mine === generation) token = value;
      return value;
    },
    (error: unknown) => {
      throw error;
    },
  );
  pending = request;
  void request
    .finally(() => {
      if (pending === request) pending = null;
    })
    .catch(() => undefined);
  return request;
}

export function setCsrfToken(value: string) {
  generation++;
  token = value;
  pending = null;
}

export function resetCsrfToken() {
  generation++;
  token = null;
  pending = null;
}

export async function renewCsrfToken() {
  resetCsrfToken();
  return getCsrfToken();
}
