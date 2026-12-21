// U8 fixtures: fake Dumaguete people (Ana R., Ben S., Carla M.) and their notices, shaped as the API answers.
import { http, HttpResponse } from 'msw/http';
import type { Me } from '@/api/types';
import { noticeKinds, type Notice, type NoticeKind } from '@/notifications/types';
import { errors, meExample } from './fixtures';
import { apiUrl } from './handlers';

export const gutterTask = '01JBF6Q2M8R4T6V8X0Z2B4D6F8';

export const ana: Me = {
  ...meExample,
  ulid: '01JC0ANA0000000000000000AN',
  display_name: 'Ana Reyes',
  photo_url: null,
  bio: 'Nurse at Silliman Medical Center. I post small jobs around the house in Piapi.',
  language: 'en',
  barangay: { key: 'piapi', name: 'Piapi' },
  tier: 1,
  verification: null,
  skills: [
    { key: 'laundry', label: 'Laundry' },
    { key: 'errands_delivery', label: 'Errands and delivery' },
    { key: 'house_cleaning', label: 'House cleaning' },
  ],
  stats: { rating_avg: '4.9', rating_count: 8, tasks_done: 2, tasks_posted: 9, standing: 100 },
  created_at: '2026-10-21T10:12:00Z',
};

export const ben: Me = {
  ...ana,
  ulid: '01JC0BEN0000000000000000BN',
  display_name: 'Ben Santos',
  bio: 'Handyman and helper around Daro and Bantayan. Gutters, gates, carrying, small repairs.',
  barangay: { key: 'daro', name: 'Daro' },
  tier: 2,
  verification: { status: 'approved' },
  skills: [
    { key: 'repairs', label: 'Repairs' },
    { key: 'gardening', label: 'Gardening' },
    { key: 'errands_delivery', label: 'Errands and delivery' },
  ],
  stats: { rating_avg: '4.8', rating_count: 12, tasks_done: 22, tasks_posted: 1, standing: 92 },
};

export const carla: Me = {
  ...ana,
  ulid: '01JC0CAR0000000000000000CA',
  display_name: 'Carla Mendoza',
  barangay: { key: 'bantayan', name: 'Bantayan' },
  stats: { ...ana.stats, standing: 64 },
};

export const meStates = {
  tier0: {
    ...ana,
    display_name: 'Lito Mendez',
    bio: null,
    photo_url: null,
    barangay: { key: 'bantayan', name: 'Bantayan' },
    tier: 0,
    profile_complete: false,
    missing: ['photo', 'bio'],
    skills: [],
    can_post: false,
    post_blocked_reason: 'tier_too_low',
  },
  pending: { ...ana, verification: { status: 'pending' } },
  rejected: { ...ana, verification: { status: 'rejected' } },
  reverify: {
    ...ben,
    reverify_required: true,
    can_post: false,
    post_blocked_reason: 'reverify_required',
  },
  review: { ...ben, can_post: false, post_blocked_reason: 'dormant_review' },
  suspended: {
    ...ben,
    status: 'suspended',
    suspended_reason: 'Repeated no-shows after being picked.',
    can_post: false,
    post_blocked_reason: 'suspended',
  },
  fil: { ...ben, language: 'fil' },
  low: { ...ben, stats: { ...ben.stats, standing: 42 } },
  fair: { ...ben, stats: { ...ben.stats, standing: 64 } },
} satisfies Record<string, Me>;

const examples: Record<NoticeKind, Pick<Notice, 'title' | 'body'>> = {
  new_applicant: {
    title: 'New applicant',
    body: 'Ben S. applied to "Clean the roof gutter before the rains".',
  },
  applications_full: {
    title: 'Applications full',
    body: '"Clean the roof gutter before the rains" has 15 applicants. Pick one to go on.',
  },
  question_received: {
    title: 'New question',
    body: 'Ben S. asked about "Clean the roof gutter before the rains".',
  },
  applicant_withdrew: {
    title: 'Applicant withdrew',
    body: 'Carla M. withdrew from "Clean the roof gutter before the rains".',
  },
  pick_reminder: {
    title: 'Pick someone',
    body: '"Clean the roof gutter before the rains" has applicants waiting for your pick.',
  },
  accepted: {
    title: 'You were picked',
    body: 'You were picked for "Clean the roof gutter before the rains".',
  },
  not_selected: {
    title: 'Not picked this time',
    body: 'Ana R. picked someone else for "Clean the roof gutter before the rains".',
  },
  task_started: { title: 'Task started', body: 'Ben S. started "Clean the roof gutter…"' },
  proof_submitted: {
    title: 'Work reported done',
    body: 'Ben says the work is done. Points release to Ben on Thu 26 Nov, 11:10 AM unless you confirm sooner.',
  },
  auto_release_soon: {
    title: 'Points release in 2 hours',
    body: '"Clean the roof gutter…" releases 380 pts to Ben S. at 11:10 AM unless you report a problem.',
  },
  completed: {
    title: 'Task complete',
    body: 'Ana R. confirmed "Clean the roof gutter…" 380 pts are in your wallet.',
  },
  cancelled: { title: 'Task cancelled', body: 'Ana R. cancelled "Clean the roof gutter…".' },
  task_reopened: {
    title: 'Task open again',
    body: '"Clean the roof gutter…" is open again. Pick another applicant.',
  },
  task_expired: { title: 'Task expired', body: '"Clean the roof gutter…" passed its deadline.' },
  new_message: { title: 'New message from Ben S.', body: '"Nasa gate na po ako."' },
  dispute_opened: {
    title: 'Problem reported',
    body: 'Ana R. reported a problem with "Clean the roof gutter…". Give your side.',
  },
  dispute_resolved: {
    title: 'Problem decided',
    body: 'Our team decided the problem with "Clean the roof gutter…".',
  },
  cash_in_paid: { title: 'Points added', body: '150 pts from GCash are in your wallet.' },
  cash_out_paid: { title: 'Cash-out sent', body: '₱985 is on its way to GCash •••• 4567.' },
  cash_out_failed: {
    title: 'Cash-out failed',
    body: 'GCash couldn’t take ₱985. Your 1,000 pts come back to your wallet.',
  },
  verification_result: {
    title: 'ID check approved',
    body: 'You’re ID verified. You can post up to 5,000 pts and cash out.',
  },
  rate_reminder: {
    title: 'Rate Ana R.',
    body: 'Ana R. rated you for "Clean the roof gutter before the rains". Rate her too, and both ratings show.',
  },
  new_sign_in: {
    title: 'New sign-in',
    body: 'Your account was just signed in on a new device. If this wasn\'t you, sign out of all devices. Device: "Redmi Note 12"',
  },
  standing_lowered: {
    title: 'Standing lowered',
    body: 'You dropped out of a task after being picked. Your standing is now 90 of 100.',
  },
  cancel_requested: {
    title: 'Cancel requested',
    body: 'Ana R. asked to cancel "Clean the roof gutter…". Answer in the task.',
  },
  account_warning: {
    title: 'A note from our team',
    body: 'Please keep chat about the task. Asking for a phone number before the pick isn’t allowed.',
  },
  payout_account_added: {
    title: 'Payout number added',
    body: 'GCash •••• 4567 can receive cash-outs from Thu 22 Oct, 6:20 PM.',
  },
};

const taskless: string[] = [
  'cash_in_paid',
  'cash_out_paid',
  'cash_out_failed',
  'verification_result',
  'new_sign_in',
  'account_warning',
  'payout_account_added',
];

function uuid(n: number) {
  return `9b1f3c0e-2a4d-4c55-9a1e-${String(n).padStart(12, '0')}`;
}

export function notice(kind: string, overrides: Partial<Notice> = {}): Notice {
  const known = kind in examples ? examples[kind as NoticeKind] : null;
  const index = noticeKinds.indexOf(kind as NoticeKind);
  return {
    id: uuid(index >= 0 ? index + 1 : 999),
    kind,
    title: known?.title ?? 'Something new',
    body: known?.body ?? 'A notice type this version doesn’t know yet shows its text.',
    task_ulid: taskless.includes(kind) || !known ? null : gutterTask,
    reason: kind === 'standing_lowered' ? 'worker_dropout' : null,
    standing: kind === 'standing_lowered' ? 90 : null,
    read_at: '2026-11-27T01:30:00Z',
    created_at: '2026-11-26T03:05:00Z',
    ...overrides,
  };
}

// Ben on Fri 27 Nov 2026, 9:41 AM (01:41 UTC): two unread today, two yesterday, one on Sun 22 Nov.
export const benNotices: Notice[] = [
  notice('rate_reminder', { id: uuid(101), read_at: null, created_at: '2026-11-27T00:15:00Z' }),
  notice('new_sign_in', { id: uuid(102), read_at: null, created_at: '2026-11-26T23:02:00Z' }),
  notice('cash_out_paid', { id: uuid(103), created_at: '2026-11-26T06:45:00Z' }),
  notice('completed', { id: uuid(104), created_at: '2026-11-26T03:05:00Z' }),
  notice('standing_lowered', { id: uuid(105), created_at: '2026-11-22T08:10:00Z' }),
];

// Ana's poster notices on Thu 26 Nov.
export const anaNotices: Notice[] = [
  notice('proof_submitted', { id: uuid(201), read_at: null, created_at: '2026-11-26T01:40:00Z' }),
  notice('auto_release_soon', { id: uuid(202), read_at: null, created_at: '2026-11-26T01:10:00Z' }),
  notice('new_message', { id: uuid(203), created_at: '2026-11-26T00:58:00Z' }),
  notice('task_started', { id: uuid(204), created_at: '2026-11-26T00:30:00Z' }),
  notice('cash_in_paid', { id: uuid(205), created_at: '2026-11-25T01:16:00Z' }),
  notice('new_applicant', { id: uuid(206), created_at: '2026-11-25T07:02:00Z' }),
];

// A stand-in for GET /me/notifications and POST /me/notifications/read over one list, paged by an opaque cursor.
export function noticeHandlers(start: Notice[], { perPage = 20 }: { perPage?: number } = {}) {
  const list = start.map((item) => ({ ...item }));
  const unread = () => list.filter((item) => item.read_at === null).length;
  const reads: unknown[] = [];
  const handlers = [
    http.get(apiUrl('/me/notifications'), ({ request }) => {
      const params = new URL(request.url).searchParams;
      const size = Math.min(Number(params.get('per_page') ?? perPage), perPage);
      const only = params.get('unread') === '1';
      const cursor = params.get('cursor');
      const from = cursor ? Number(cursor.replace('page-', '')) : 0;
      const rows = list.filter((item) => !only || item.read_at === null);
      const page = rows.slice(from, from + size);
      const next = from + size < rows.length ? `page-${from + size}` : null;
      return HttpResponse.json({
        data: page,
        meta: { next_cursor: next, per_page: size, unread_count: unread() },
      });
    }),
    http.post(apiUrl('/me/notifications/read'), async ({ request }) => {
      const body = (await request.json()) as { ids?: string[] } | null;
      reads.push(body);
      for (const item of list) {
        if (item.read_at === null && (!body?.ids || body.ids.includes(item.id))) {
          item.read_at = '2026-11-27T01:41:00Z';
        }
      }
      return HttpResponse.json({ data: { unread_count: unread() } });
    }),
  ];
  return { handlers, reads, list };
}

export const meHandlers = {
  revokeAll: () =>
    http.post(apiUrl('/auth/tokens/revoke-all'), () => new HttpResponse(null, { status: 204 })),
  devicesRefused: () =>
    http.post(apiUrl('/me/devices'), () =>
      HttpResponse.json(
        {
          message: 'Push notifications are not available on the web app yet.',
          code: 'WEB_PUSH_NOT_AVAILABLE',
          errors: {},
        },
        { status: 403 },
      ),
    ),
  patchRefused: (status: 403 | 422 | 429 | 500, body: object = {}) =>
    http.patch(apiUrl('/me'), () =>
      status === 403
        ? HttpResponse.json(errors.accountSuspended, { status })
        : status === 429
          ? HttpResponse.json({ ...errors.tooMany, errors: { retry_after: 30 } }, { status })
          : status === 422
            ? HttpResponse.json(
                { message: 'Invalid.', code: 'VALIDATION_FAILED', errors: {}, ...body },
                { status },
              )
            : HttpResponse.json(
                { message: 'Server error.', code: 'SERVER_ERROR', errors: {} },
                { status },
              ),
    ),
  cursorRefused: () =>
    http.get(apiUrl('/me/notifications'), ({ request }) =>
      new URL(request.url).searchParams.has('cursor')
        ? HttpResponse.json(
            {
              message: 'The cursor is not valid for this list.',
              code: 'VALIDATION_FAILED',
              errors: { cursor: ['The cursor is not valid for this list.'] },
            },
            { status: 422 },
          )
        : undefined,
    ),
  tooMany: (path: string, seconds = 38) =>
    http.get(apiUrl(path), () =>
      HttpResponse.json(errors.tooMany, {
        status: 429,
        headers: { 'Retry-After': String(seconds) },
      }),
    ),
};
