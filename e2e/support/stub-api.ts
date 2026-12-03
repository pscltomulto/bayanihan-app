import type { BrowserContext } from '@playwright/test';

const api = process.env.E2E_API_URL ?? 'http://localhost:8000';

export const stubUser = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6T',
  phone: '+639175550123',
  display_name: 'Maria Santos',
  photo_url: null,
  bio: 'Laundry and house cleaning, Poblacion area.',
  language: 'en',
  barangay: { key: 'poblacion-1', name: 'Poblacion 1' },
  tier: 1,
  status: 'active',
  suspended_reason: null,
  profile_complete: true,
  missing: [],
  skills: [],
  reverify_required: false,
  can_post: true,
  post_blocked_reason: null,
  verification: null,
  stats: { rating_avg: '0.0', rating_count: 0, tasks_done: 0, tasks_posted: 0, standing: 100 },
  consent: {
    required: false,
    terms_version: '2026-12-01',
    privacy_version: '2026-12-01',
    accepted_at: '2026-10-23T05:13:00Z',
  },
  created_at: '2026-10-23T05:12:00Z',
};

// The shell specs run without an API: the session check answers as a signed-in user, anything else is a 404.
export async function stubApi(context: BrowserContext, user: object | null = stubUser) {
  await context.route(`${api}/api/v1/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = {
      'Access-Control-Allow-Origin': route.request().headers()['origin'] ?? '*',
      'Access-Control-Allow-Credentials': 'true',
    };
    if (pathname === '/api/v1/auth/csrf') {
      return route.fulfill({ json: { data: { csrf_token: 'stub-token' } }, headers });
    }
    if (pathname === '/api/v1/me' && route.request().method() === 'GET') {
      return user
        ? route.fulfill({ json: { data: user }, headers })
        : route.fulfill({
            status: 401,
            json: { message: 'Unauthenticated.', code: 'UNAUTHENTICATED', errors: {} },
            headers,
          });
    }
    return route.fulfill({
      status: 404,
      json: { message: 'Not stubbed.', code: 'NOT_FOUND', errors: {} },
      headers,
    });
  });
}
