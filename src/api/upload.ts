import { apiBase } from './config';
import { getCsrfToken, renewCsrfToken } from './csrf';
import { errorFromResponse, networkError } from './errors';
import { consentRequired, sessionEnded } from './session';

export type UploadOptions = {
  method?: 'POST' | 'PUT';
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

// A phone on a weak signal can stall an upload forever; after this long it counts as a lost answer.
export const uploadTiming = { timeout: 60_000 };

type Answer = { status: number; body: unknown; retryAfter: string | null };

function sendOnce(path: string, form: FormData, token: string, options: UploadOptions) {
  return new Promise<Answer>((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const request = new XMLHttpRequest();
    const cancel = () => request.abort();
    const stopListening = () => options.signal?.removeEventListener('abort', cancel);
    request.open(options.method ?? 'POST', `${apiBase()}${path}`);
    request.withCredentials = true;
    request.timeout = uploadTiming.timeout;
    request.setRequestHeader('Accept', 'application/json');
    request.setRequestHeader('X-CSRF-TOKEN', token);
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && event.total > 0)
        options.onProgress?.(event.loaded / event.total);
    });
    request.addEventListener('load', () => {
      stopListening();
      let body: unknown = null;
      try {
        body = request.responseText ? JSON.parse(request.responseText) : null;
      } catch {
        body = null;
      }
      resolve({
        status: request.status,
        body,
        retryAfter: request.getResponseHeader('Retry-After'),
      });
    });
    request.addEventListener('error', () => {
      stopListening();
      reject(networkError());
    });
    request.addEventListener('timeout', () => {
      stopListening();
      reject(networkError());
    });
    request.addEventListener('abort', () => {
      stopListening();
      reject(new DOMException('Aborted', 'AbortError'));
    });
    options.signal?.addEventListener('abort', cancel, { once: true });
    request.send(form);
  });
}

export async function upload<T = unknown>(
  path: string,
  form: FormData,
  options: UploadOptions = {},
): Promise<T> {
  let answer = await sendOnce(path, form, await getCsrfToken(), options);
  if (answer.status === 419) answer = await sendOnce(path, form, await renewCsrfToken(), options);

  if (answer.status >= 200 && answer.status < 300) {
    options.onProgress?.(1);
    return answer.body as T;
  }
  if (answer.status === 401) await sessionEnded();
  const error = errorFromResponse(answer.status, answer.body, answer.retryAfter);
  if (error.code === 'CONSENT_REQUIRED') consentRequired();
  throw error;
}
