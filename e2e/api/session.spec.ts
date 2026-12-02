import { expect, test } from '@playwright/test';
import {
  artisan,
  assertReportedTarget,
  resetRateLimits,
  reportedTarget,
} from '../support/api/artisan';
import { apiEnv, assertSafeTarget } from '../support/api/env';
import { codeSince, logMark } from '../support/api/otp';
import { phone } from '../support/api/phones';
import { apiContext, csrf } from '../support/api/sign-in';

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => resetRateLimits());

test('the fixture helpers refuse any database that is not an _e2e one, or a remote API', () => {
  expect(() => artisan(['about'], { ...apiEnv, DB_DATABASE: 'bayanihan' })).toThrow(
    /must end in _e2e/,
  );
  expect(() => assertSafeTarget('bayanihan_e2e', 'https://api.example.ph')).toThrow(/localhost/);
});

test('the reset trusts what Laravel reports, not the variables it was given', () => {
  const safe = { database: 'bayanihan_e2e', redis: '14', cache: '15', configCached: false };
  expect(() => assertReportedTarget(safe)).not.toThrow();
  expect(() => assertReportedTarget({ ...safe, database: 'bayanihan' })).toThrow(/bayanihan/);
  expect(() => assertReportedTarget({ ...safe, redis: '0' })).toThrow(/Redis/);
  expect(() => assertReportedTarget({ ...safe, cache: '1' })).toThrow(/cache/);
  expect(() => assertReportedTarget({ ...safe, configCached: true })).toThrow(/cached/);
  expect(reportedTarget()).toEqual(safe);
});

test('a web app session: token, code from the log, sign-in by cookie, 419 and a readable 429', async () => {
  const api = await apiContext();
  const number = phone(0, 1);

  const token = await csrf(api);
  expect(token.length).toBeGreaterThan(20);

  const mark = logMark();
  const requested = await api.post('auth/otp/request', {
    headers: { 'X-CSRF-TOKEN': token, 'X-Device-Id': 'e2e-device-session-1' },
    data: { phone: number },
  });
  expect(requested.status()).toBe(202);
  expect(await requested.json()).toEqual({ data: { expires_in: 300, resend_in: 60 } });
  const code = codeSince(mark);
  expect(code).toMatch(/^\d{6}$/);

  const verified = await api.post('auth/otp/verify', {
    headers: { 'X-CSRF-TOKEN': token },
    data: { phone: number, code },
  });
  expect(verified.status()).toBe(200);
  const body = (await verified.json()) as {
    data: { csrf_token: string; is_new: boolean; token?: string; user: { phone: string } };
  };
  expect(body.data.is_new).toBe(true);
  expect(body.data.token).toBeUndefined();
  expect(body.data.csrf_token).toEqual(expect.any(String));
  expect(body.data.user.phone).toBe('+639000000001');

  const me = await api.get('me');
  expect(me.status()).toBe(200);

  const noToken = await api.patch('me', { data: { bio: 'Hi' } });
  expect(noToken.status()).toBe(419);
  expect(await noToken.json()).toMatchObject({ code: 'PAGE_EXPIRED' });

  const again = await api.post('auth/otp/request', {
    headers: { 'X-CSRF-TOKEN': body.data.csrf_token, 'X-Device-Id': 'e2e-device-session-1' },
    data: { phone: number },
  });
  expect(again.status()).toBe(429);
  const limited = (await again.json()) as { code: string; errors: { retry_after: number } };
  expect(limited.code).toBe('TOO_MANY_REQUESTS');
  expect(limited.errors.retry_after).toBeGreaterThan(0);
  expect(Number(again.headers()['retry-after'])).toBe(limited.errors.retry_after);
  expect(again.headers()['access-control-expose-headers']?.toLowerCase()).toContain('retry-after');
  await api.dispose();
});

test('an origin that is not the web app gets 403 NOT_A_WEB_APP_ORIGIN', async () => {
  const api = await apiContext('http://localhost:9999');
  const response = await api.get('auth/csrf');
  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({ code: 'NOT_A_WEB_APP_ORIGIN' });
  await api.dispose();
});
