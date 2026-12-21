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
import {
  feedPage,
  feedTasks,
  posterTask,
  profileExample,
  quoteExample,
  reviewsExample,
  taskDetail,
  walletExample,
} from './tasks';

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
  http.get(apiUrl('/tasks'), () => HttpResponse.json(feedPage(feedTasks))),
  http.get(apiUrl('/tasks/quote'), ({ request }) => {
    const points = Number(new URL(request.url).searchParams.get('points'));
    const fee = Math.max(Math.floor((points * 5) / 100), 10);
    return HttpResponse.json({
      data: { ...quoteExample, points, fee, worker_receives: points - fee },
    });
  }),
  http.post(apiUrl('/tasks'), () => HttpResponse.json({ data: posterTask }, { status: 201 })),
  http.get(apiUrl('/tasks/:ulid'), ({ params }) =>
    HttpResponse.json({
      data: params.ulid === posterTask.ulid ? posterTask : { ...taskDetail, ulid: params.ulid },
    }),
  ),
  http.post(apiUrl('/tasks/:ulid/photos'), ({ request, params }) =>
    HttpResponse.json(
      {
        data: { url: `http://localhost:8000/storage/tasks/${String(params.ulid)}/p.jpg`, sort: 0 },
      },
      { status: 201, headers: cors(request) },
    ),
  ),
  http.get(apiUrl('/users/:ulid'), ({ params }) =>
    HttpResponse.json({ data: { ...profileExample, ulid: params.ulid } }),
  ),
  http.get(apiUrl('/users/:ulid/ratings'), () =>
    HttpResponse.json({ data: reviewsExample, meta: { next_cursor: null, per_page: 20 } }),
  ),
  http.get(apiUrl('/wallet'), () => HttpResponse.json({ data: walletExample })),
  http.get(apiUrl('/me/notifications'), ({ request }) =>
    HttpResponse.json({
      data: [],
      meta: {
        next_cursor: null,
        per_page: Number(new URL(request.url).searchParams.get('per_page') ?? 20),
        unread_count: 0,
      },
    }),
  ),
];
