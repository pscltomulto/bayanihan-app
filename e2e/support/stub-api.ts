import type { BrowserContext } from '@playwright/test';
import { barangays, categories, detailOf, feed, myTask, profile, wallet } from '../fixtures/tasks';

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

const tileHost = 'https://tiles.openfreemap.org';

// A local stand-in for OpenFreeMap: a style with one local source and its attribution, and empty tiles, glyphs and sprites.
export const stubStyle = {
  version: 8,
  name: 'stub',
  glyphs: `${tileHost}/fonts/{fontstack}/{range}.pbf`,
  sources: {
    base: {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [123.3054, 9.3068] },
            properties: {},
          },
        ],
      },
      attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#EFEDEA' } },
    { id: 'base', type: 'circle', source: 'base', paint: { 'circle-radius': 2 } },
  ],
};

export async function stubMapHost(context: BrowserContext) {
  await context.route(`${tileHost}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith('/styles/')) return route.fulfill({ json: stubStyle });
    if (pathname.startsWith('/fonts/') || pathname.startsWith('/planet')) {
      return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: '' });
    }
    if (pathname.startsWith('/sprites/')) {
      return pathname.endsWith('.json')
        ? route.fulfill({ json: {} })
        : route.fulfill({ status: 404, body: '' });
    }
    return route.fallback();
  });
}

const known = (ulid: string) => feed.find((item) => item.ulid === ulid);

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
    const method = route.request().method();
    if (method === 'GET' && pathname === '/api/v1/tasks') {
      return route.fulfill({
        json: { data: feed, meta: { next_cursor: null, per_page: 20 } },
        headers,
      });
    }
    if (method === 'GET' && pathname === '/api/v1/tasks/quote') {
      const points = Number(new URL(route.request().url()).searchParams.get('points'));
      const fee = Math.max(Math.floor((points * 5) / 100), 10);
      return route.fulfill({
        json: {
          data: { points, fee, worker_receives: points - fee, available: 1250, max_points: 1000 },
        },
        headers,
      });
    }
    const taskMatch = /^\/api\/v1\/tasks\/([0-9a-z]{26})$/i.exec(pathname);
    if (method === 'GET' && taskMatch) {
      const ulid = taskMatch[1]!;
      if (ulid === myTask.ulid) return route.fulfill({ json: { data: myTask }, headers });
      const item = known(ulid);
      return item
        ? route.fulfill({ json: { data: detailOf(item) }, headers })
        : route.fulfill({
            status: 404,
            json: { message: 'Resource not found.', code: 'NOT_FOUND', errors: {} },
            headers,
          });
    }
    if (method === 'POST' && pathname === '/api/v1/tasks') {
      return route.fulfill({ status: 201, json: { data: myTask }, headers });
    }
    if (method === 'POST' && /^\/api\/v1\/tasks\/\w+\/photos$/.test(pathname)) {
      return route.fulfill({
        status: 201,
        json: { data: { url: 'http://localhost:8000/storage/tasks/p.jpg', sort: 0 } },
        headers,
      });
    }
    if (method === 'GET' && pathname === '/api/v1/categories') {
      return route.fulfill({ json: { data: categories }, headers });
    }
    if (method === 'GET' && pathname === '/api/v1/barangays') {
      return route.fulfill({ json: { data: barangays }, headers });
    }
    if (method === 'GET' && pathname === '/api/v1/wallet') {
      return route.fulfill({ json: { data: wallet }, headers });
    }
    if (method === 'GET' && /^\/api\/v1\/users\/\w+\/ratings$/.test(pathname)) {
      return route.fulfill({
        json: { data: [], meta: { next_cursor: null, per_page: 20 } },
        headers,
      });
    }
    if (method === 'GET' && /^\/api\/v1\/users\/\w+$/.test(pathname)) {
      return route.fulfill({ json: { data: profile }, headers });
    }
    if (method === 'GET' && pathname === '/api/v1/me/notifications') {
      return route.fulfill({
        json: { data: [], meta: { next_cursor: null, per_page: 20, unread_count: 0 } },
        headers,
      });
    }
    if (pathname === '/api/v1/me' && method === 'GET') {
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
