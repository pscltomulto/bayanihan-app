import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { csrfToken, errors, meExample } from '@/test/msw/fixtures';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { api, onUnauthenticated } from './client';
import { getCsrfToken, renewCsrfToken, resetCsrfToken, setCsrfToken } from './csrf';
import { ApiError } from './errors';
import { deviceId } from './device';
import { upload } from './upload';

type Seen = { method: string; url: string; csrf: string | null };

let seen: Seen[] = [];

function record() {
  server.events.on('request:start', ({ request }) => {
    seen.push({
      method: request.method,
      url: request.url,
      csrf: request.headers.get('X-CSRF-TOKEN'),
    });
  });
}

function csrfFetches() {
  return seen.filter((request) => request.url === apiUrl('/auth/csrf')).length;
}

beforeEach(() => {
  seen = [];
  resetCsrfToken();
  localStorage.clear();
  record();
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe('api()', () => {
  test('calls the API origin with the session cookie and asks for JSON', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    let accept: string | null = null;
    server.use(
      http.get(apiUrl('/me'), ({ request }) => {
        accept = request.headers.get('Accept');
        return HttpResponse.json({ data: meExample });
      }),
    );
    const body = await api<{ data: typeof meExample }>('/me');
    expect(body.data.ulid).toBe(meExample.ulid);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('http://localhost:8000/api/v1/me');
    expect(spy.mock.calls[0]![1]).toMatchObject({ credentials: 'include' });
    expect(accept).toBe('application/json');
    spy.mockRestore();
  });

  test('sends no CSRF header on a read and does not fetch a token for it', async () => {
    await api('/me');
    expect(seen.map((request) => request.csrf)).toEqual([null]);
    expect(csrfFetches()).toBe(0);
  });

  test('fetches the token once, lazily, and sends it on every write', async () => {
    await api('/me', { method: 'PATCH', body: { bio: 'Hi' } });
    await api('/auth/token', { method: 'DELETE' });
    expect(csrfFetches()).toBe(1);
    expect(seen.filter((request) => request.method !== 'GET').map((r) => r.csrf)).toEqual([
      csrfToken,
      csrfToken,
    ]);
  });

  test('two writes at once share one token request', async () => {
    await Promise.all([
      api('/me', { method: 'PATCH', body: {} }),
      api('/me', { method: 'PATCH', body: {} }),
    ]);
    expect(csrfFetches()).toBe(1);
  });

  test('sends a JSON body with its content type', async () => {
    let received: unknown;
    let type: string | null = null;
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        type = request.headers.get('Content-Type');
        received = await request.json();
        return HttpResponse.json({ data: meExample });
      }),
    );
    await api('/me', { method: 'PATCH', body: { language: 'fil' } });
    expect(type).toBe('application/json');
    expect(received).toEqual({ language: 'fil' });
  });

  test('a token handed over by sign-in replaces the one in memory', async () => {
    setCsrfToken('from-verify');
    await api('/me', { method: 'PATCH', body: {} });
    expect(csrfFetches()).toBe(0);
    expect(seen.at(-1)!.csrf).toBe('from-verify');
  });

  test('a 204 resolves with nothing', async () => {
    await expect(api('/auth/token', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  describe('419 PAGE_EXPIRED', () => {
    test('gets a new token and retries the request once', async () => {
      let patches = 0;
      server.use(
        http.patch(apiUrl('/me'), () => {
          patches++;
          return patches === 1
            ? HttpResponse.json(errors.pageExpired, { status: 419 })
            : HttpResponse.json({ data: meExample });
        }),
      );
      setCsrfToken('stale');
      await api('/me', { method: 'PATCH', body: {} });
      expect(patches).toBe(2);
      expect(csrfFetches()).toBe(1);
      expect(seen.filter((r) => r.method === 'PATCH').map((r) => r.csrf)).toEqual([
        'stale',
        csrfToken,
      ]);
    });

    test('a second 419 is surfaced, not retried again', async () => {
      let patches = 0;
      server.use(
        http.patch(apiUrl('/me'), () => {
          patches++;
          return HttpResponse.json(errors.pageExpired, { status: 419 });
        }),
      );
      const error = await api('/me', { method: 'PATCH', body: {} }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 419, code: 'PAGE_EXPIRED' });
      expect(patches).toBe(2);
    });

    test('a request with an Idempotency-Key is never retried', async () => {
      let posts = 0;
      server.use(
        http.post(apiUrl('/wallet/cash-ins'), () => {
          posts++;
          return HttpResponse.json(errors.pageExpired, { status: 419 });
        }),
      );
      const error = await api('/wallet/cash-ins', {
        method: 'POST',
        body: { points: 100 },
        idempotencyKey: 'key-1',
      }).catch((e: unknown) => e);
      expect(error).toMatchObject({ status: 419 });
      expect(posts).toBe(1);
      expect(csrfFetches()).toBe(2);

      await api('/me', { method: 'PATCH', body: {} });
      expect(csrfFetches()).toBe(2);
    });

    test('a token request that was overtaken cannot overwrite the newer token', async () => {
      let served = 0;
      server.use(
        http.get(apiUrl('/auth/csrf'), async () => {
          const mine = ++served;
          if (mine === 1) await delay(50);
          return HttpResponse.json({ data: { csrf_token: `token-${mine}` } });
        }),
      );
      const first = getCsrfToken();
      const second = renewCsrfToken();
      expect(await second).toBe('token-2');
      await first;
      expect(await getCsrfToken()).toBe('token-2');
      expect(served).toBe(2);
    });
  });

  describe('401', () => {
    test('drops the token, asks for a new one and tells the app the session ended', async () => {
      const ended = vi.fn();
      const stop = onUnauthenticated(ended);
      setCsrfToken('old');
      server.use(
        http.patch(
          apiUrl('/me'),
          () => HttpResponse.json(errors.unauthenticated, { status: 401 }),
          { once: true },
        ),
      );
      const error = await api('/me', { method: 'PATCH', body: {} }).catch((e: unknown) => e);
      expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
      expect(csrfFetches()).toBe(1);
      expect(ended).toHaveBeenCalledOnce();

      await api('/me', { method: 'PATCH', body: {} });
      expect(seen.at(-1)!.csrf).toBe(csrfToken);
      stop();
    });
  });

  describe('errors', () => {
    test('a 422 keeps the field errors', async () => {
      server.use(
        http.post(apiUrl('/auth/otp/request'), () =>
          HttpResponse.json(errors.phoneInvalid, { status: 422 }),
        ),
      );
      const error = await api('/auth/otp/request', { method: 'POST', body: {} }).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({
        kind: 'http',
        status: 422,
        code: 'VALIDATION_FAILED',
        message: errors.phoneInvalid.message,
        errors: errors.phoneInvalid.errors,
      });
    });

    test('a 429 takes its retry time from errors.retry_after', async () => {
      server.use(
        http.get(apiUrl('/me'), () =>
          HttpResponse.json(
            { ...errors.tooMany, errors: { retry_after: 2530 } },
            { status: 429, headers: { 'Retry-After': '9' } },
          ),
        ),
      );
      const error = await api('/me').catch((e: unknown) => e);
      expect(error).toMatchObject({ status: 429, code: 'TOO_MANY_REQUESTS', retryAfter: 2530 });
    });

    test('a 429 without errors.retry_after falls back to the Retry-After header', async () => {
      server.use(
        http.get(apiUrl('/me'), () =>
          HttpResponse.json(
            { message: 'Too many requests.', code: 'TOO_MANY_REQUESTS', errors: {} },
            { status: 429, headers: { 'Retry-After': '42' } },
          ),
        ),
      );
      const error = await api('/me').catch((e: unknown) => e);
      expect(error).toMatchObject({ retryAfter: 42 });
    });

    test('a 5xx is a server error, even without a JSON body', async () => {
      server.use(http.get(apiUrl('/me'), () => new HttpResponse('Bad gateway', { status: 502 })));
      const error = await api('/me').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ kind: 'server', status: 502 });
    });

    test('a dropped connection is a network error', async () => {
      server.use(http.get(apiUrl('/me'), () => HttpResponse.error()));
      const error = await api('/me').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ kind: 'network', status: 0 });
    });
  });
});

describe('deviceId()', () => {
  test('is a stable id of 8 to 100 characters for this install', () => {
    const id = deviceId();
    expect(id.length).toBeGreaterThanOrEqual(8);
    expect(id.length).toBeLessThanOrEqual(100);
    expect(deviceId()).toBe(id);
  });
});

describe('upload()', () => {
  function photo() {
    const form = new FormData();
    form.append('photo', new File([new Uint8Array(4096)], 'me.jpg', { type: 'image/jpeg' }));
    return form;
  }

  test('sends multipart with the cookie and token, reporting progress', async () => {
    let fileName: string | undefined;
    server.use(
      http.post(apiUrl('/me/photo'), async ({ request }) => {
        const form = await request.formData();
        fileName = (form.get('photo') as File).name;
        return HttpResponse.json({ data: meExample }, { headers: cors(request) });
      }),
    );
    const send = vi.spyOn(XMLHttpRequest.prototype, 'send');
    const progress: number[] = [];
    const body = await upload<{ data: typeof meExample }>('/me/photo', photo(), {
      onProgress: (fraction) => progress.push(fraction),
    });
    expect(body.data.ulid).toBe(meExample.ulid);
    expect(fileName).toBe('me.jpg');
    const post = seen.find((request) => request.method === 'POST')!;
    expect(post.csrf).toBe(csrfToken);
    expect((send.mock.contexts[0] as XMLHttpRequest).withCredentials).toBe(true);
    expect(progress.at(-1)).toBe(1);
    send.mockRestore();
  });

  test('follows the 419 rule: one new token, one retry', async () => {
    let posts = 0;
    server.use(
      http.post(apiUrl('/me/photo'), ({ request }) => {
        posts++;
        return posts === 1
          ? HttpResponse.json(errors.pageExpired, { status: 419, headers: cors(request) })
          : HttpResponse.json({ data: meExample }, { headers: cors(request) });
      }),
    );
    setCsrfToken('stale');
    await upload('/me/photo', photo());
    expect(posts).toBe(2);
    expect(csrfFetches()).toBe(1);
  });

  test('a 401 ends the session; a 422 keeps the field errors', async () => {
    const ended = vi.fn();
    const stop = onUnauthenticated(ended);
    server.use(
      http.post(apiUrl('/me/photo'), ({ request }) =>
        HttpResponse.json(errors.unauthenticated, { status: 401, headers: cors(request) }),
      ),
    );
    await expect(upload('/me/photo', photo())).rejects.toMatchObject({ status: 401 });
    expect(ended).toHaveBeenCalledOnce();
    stop();

    server.use(
      http.post(apiUrl('/me/photo'), ({ request }) =>
        HttpResponse.json(errors.photoType, { status: 422, headers: cors(request) }),
      ),
    );
    await expect(upload('/me/photo', photo())).rejects.toMatchObject({
      status: 422,
      errors: errors.photoType.errors,
    });
  });

  test('an already cancelled upload is refused without sending anything', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(upload('/me/photo', photo(), { signal: controller.signal })).rejects.toMatchObject(
      {
        name: 'AbortError',
      },
    );
    expect(seen.filter((request) => request.method === 'POST')).toEqual([]);
  });

  test('a finished upload stops listening to its cancel signal', async () => {
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    await upload('/me/photo', photo(), { signal: controller.signal });
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  test('a dropped connection is a network error', async () => {
    server.use(http.post(apiUrl('/me/photo'), () => HttpResponse.error()));
    await expect(upload('/me/photo', photo())).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('storage', () => {
  test('no token or cookie value is ever written to storage, only the device id', async () => {
    deviceId();
    await api('/me', { method: 'PATCH', body: {} });
    await api('/auth/otp/verify', { method: 'POST', body: { phone: '09170000001', code: '1' } });
    expect(Object.keys(localStorage)).toEqual(['bayanihan.device']);
    expect(sessionStorage.length).toBe(0);
    expect(JSON.stringify({ ...localStorage })).not.toContain(csrfToken);
    expect(document.cookie).toBe('');
  });
});
