import { http, HttpResponse } from 'msw/http';
import {
  barangaysExample,
  categoriesExample,
  consentedNewUser,
  csrfToken,
  meExample,
  otpRequested,
  skillsExample,
  verificationPending,
} from './fixtures';

export function apiUrl(path: string) {
  return `${import.meta.env.VITE_API_URL}/api/v1${path}`;
}

// jsdom's XMLHttpRequest enforces CORS like a browser, so uploads need the API's CORS answers.
export function cors(request: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': request.headers.get('Origin') ?? '*',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
    'Access-Control-Allow-Headers':
      'Accept, Content-Type, X-CSRF-TOKEN, X-Device-Id, Idempotency-Key',
    'Access-Control-Expose-Headers': 'Retry-After',
  };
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
  http.options(
    apiUrl('/*'),
    ({ request }) => new HttpResponse(null, { status: 204, headers: cors(request) }),
  ),
  http.post(apiUrl('/me/photo'), ({ request }) =>
    HttpResponse.json({ data: meExample }, { headers: cors(request) }),
  ),
  http.put(apiUrl('/me/skills'), () => HttpResponse.json({ data: skillsExample })),
  http.post(apiUrl('/me/consents'), () => HttpResponse.json({ data: consentedNewUser })),
  http.get(apiUrl('/barangays'), () => HttpResponse.json({ data: barangaysExample })),
  http.get(apiUrl('/categories'), () => HttpResponse.json({ data: categoriesExample })),
  http.get(apiUrl('/me/verification'), () => HttpResponse.json({ data: verificationPending })),
  http.post(apiUrl('/me/verification'), ({ request }) =>
    HttpResponse.json({ data: verificationPending }, { status: 201, headers: cors(request) }),
  ),
];
