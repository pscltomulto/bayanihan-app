import { http, HttpResponse } from 'msw/http';
import { csrfToken, meExample, otpRequested, skillsExample, verificationPending } from './fixtures';

export function apiUrl(path: string) {
  return `${import.meta.env.VITE_API_URL}/api/v1${path}`;
}

export const handlers = [
  http.get(apiUrl('/auth/csrf'), () => HttpResponse.json({ data: { csrf_token: csrfToken } })),
  http.post(apiUrl('/auth/otp/request'), () =>
    HttpResponse.json({ data: otpRequested }, { status: 202 }),
  ),
  http.post(apiUrl('/auth/otp/verify'), () =>
    HttpResponse.json({ data: { is_new: false, csrf_token: csrfToken, user: meExample } }),
  ),
  http.delete(apiUrl('/auth/token'), () => new HttpResponse(null, { status: 204 })),
  http.get(apiUrl('/me'), () => HttpResponse.json({ data: meExample })),
  http.patch(apiUrl('/me'), () => HttpResponse.json({ data: meExample })),
  http.post(apiUrl('/me/photo'), () => HttpResponse.json({ data: meExample })),
  http.put(apiUrl('/me/skills'), () => HttpResponse.json({ data: skillsExample })),
  http.get(apiUrl('/me/verification'), () => HttpResponse.json({ data: verificationPending })),
  http.post(apiUrl('/me/verification'), () =>
    HttpResponse.json({ data: verificationPending }, { status: 201 }),
  ),
];
