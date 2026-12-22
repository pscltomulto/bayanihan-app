import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext } from '@playwright/test';
import { apiUrl, appUrl } from './env';
import { codeSince, logMark } from './otp';

export async function apiContext(origin = appUrl) {
  return request.newContext({
    baseURL: `${apiUrl}/api/v1/`,
    extraHTTPHeaders: { Accept: 'application/json', Origin: origin, Referer: `${origin}/` },
  });
}

export async function csrf(api: APIRequestContext) {
  const response = await api.get('auth/csrf');
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: { csrf_token: string } }).data.csrf_token;
}

export async function requestCode(api: APIRequestContext, token: string, phone: string) {
  const mark = logMark();
  const response = await api.post('auth/otp/request', {
    headers: { 'X-CSRF-TOKEN': token, 'X-Device-Id': randomUUID() },
    data: { phone },
  });
  expect(response.status(), await response.text()).toBe(202);
  return codeSince(mark);
}

export async function signInByRequest(phone: string, options: { accept?: boolean } = {}) {
  const api = await apiContext();
  const token = await csrf(api);
  const code = await requestCode(api, token, phone);
  const response = await api.post('auth/otp/verify', {
    headers: { 'X-CSRF-TOKEN': token },
    data: { phone, code },
  });
  expect(response.status(), await response.text()).toBe(200);
  const body = (await response.json()) as {
    data: {
      csrf_token: string;
      is_new: boolean;
      user: { consent: { required: boolean; terms_version: string; privacy_version: string } };
    };
  };
  const { consent } = body.data.user;
  // Every write is refused until the Terms and Privacy notice are accepted, so fixtures accept first.
  if (consent.required && options.accept !== false) {
    const accepted = await api.post('me/consents', {
      headers: { 'X-CSRF-TOKEN': body.data.csrf_token },
      data: { terms_version: consent.terms_version, privacy_version: consent.privacy_version },
    });
    expect(accepted.status(), await accepted.text()).toBe(200);
    // A new account starts in Filipino; the specs that sign in this way read English.
    if (body.data.is_new) {
      const english = await api.patch('me', {
        headers: { 'X-CSRF-TOKEN': body.data.csrf_token },
        data: { language: 'en' },
      });
      expect(english.status(), await english.text()).toBe(200);
    }
  }
  return { api, csrf: body.data.csrf_token, isNew: body.data.is_new };
}

export async function submitIdCheck(
  api: APIRequestContext,
  csrf: string,
  photo: Buffer,
  fields: Record<string, string> = { id_type: 'philsys', id_consent_version: '2026-12-01' },
) {
  return api.post('me/verification', {
    headers: { 'X-CSRF-TOKEN': csrf },
    multipart: {
      ...fields,
      id_image: { name: 'id.jpg', mimeType: 'image/jpeg', buffer: photo },
      selfie: { name: 'selfie.jpg', mimeType: 'image/jpeg', buffer: photo },
    },
  });
}
