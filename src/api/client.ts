import { apiBase } from './config';
import { getCsrfToken, renewCsrfToken } from './csrf';
import { errorFromResponse, networkError } from './errors';
import { consentRequired, sessionEnded } from './session';

export { onConsentRequired, onUnauthenticated } from './session';

export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export type RequestOptions = {
  method?: Method;
  body?: unknown;
  idempotencyKey?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  // A 401 here means "not signed in", not "the session just ended".
  signedOutIsAnswer?: boolean;
  onStatus?: (status: number) => void;
};

export function isWrite(method: Method) {
  return method !== 'GET';
}

async function send(path: string, options: RequestOptions, method: Method) {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (isWrite(method)) headers['X-CSRF-TOKEN'] = await getCsrfToken();
  try {
    return await fetch(`${apiBase()}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw networkError();
  }
}

export async function api<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  let response = await send(path, options, method);

  // A 419 is refused before any work is done, so one retry is safe; money calls are retried by hand only.
  if (response.status === 419 && isWrite(method)) {
    await renewCsrfToken();
    if (!options.idempotencyKey) response = await send(path, options, method);
  }

  options.onStatus?.(response.status);
  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as T;

  if (response.status === 401 && !options.signedOutIsAnswer) await sessionEnded();
  const error = errorFromResponse(response.status, body, response.headers.get('Retry-After'));
  if (error.code === 'CONSENT_REQUIRED') consentRequired();
  throw error;
}
