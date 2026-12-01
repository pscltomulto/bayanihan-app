import { apiBase } from './config';
import { errorFromResponse, networkError } from './errors';

let token: string | null = null;
let pending: Promise<string> | null = null;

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
  pending ??= fetchToken()
    .then((value) => {
      token = value;
      return value;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

export function setCsrfToken(value: string) {
  token = value;
}

export function resetCsrfToken() {
  token = null;
  pending = null;
}

export async function renewCsrfToken() {
  resetCsrfToken();
  return getCsrfToken();
}
