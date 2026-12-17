// I6 stand-ins shaped from the API's own resources (TaskResource, ApplicantResource, MyApplicationResource,
// ChatMessageResource, TaskCardResource), not only the thin openapi examples. Fake Dumaguete people only.
import { http, HttpResponse } from 'msw/http';
import type { Me } from '@/api/types';
import type {
  Applicant,
  ChatMessage,
  ChatPage,
  MyApplication,
  MyTaskCard,
  PosterTask,
  PublicTask,
  Question,
  TaskStatus,
  UserBlock,
  WorkerTask,
} from '@/tasks/types';
import { categoriesExample, meExample } from './fixtures';
import { apiUrl, cors } from './handlers';

export const people = {
  ana: {
    ulid: '01JC4ANA0RSANT0S0000000AN1',
    display_name: 'Ana R.',
    photo_url: null,
    verified: true,
    rating_avg: '4.7',
    rating_count: 9,
  },
  ben: {
    ulid: '01JC4BEN0S0RA0000000000BN1',
    display_name: 'Ben S.',
    photo_url: null,
    verified: true,
    rating_avg: '4.8',
    rating_count: 12,
  },
  carla: {
    ulid: '01JC4CARMA0MENDE0000000CM1',
    display_name: 'Carla M.',
    photo_url: null,
    verified: false,
    rating_avg: '4.6',
    rating_count: 7,
  },
} satisfies Record<string, UserBlock>;

function meAs(user: UserBlock, barangay: { key: string; name: string }): Me {
  return {
    ...meExample,
    ulid: user.ulid,
    display_name: user.display_name,
    language: 'en',
    barangay,
  };
}

export const anaMe = meAs(people.ana, { key: 'daro', name: 'Daro' });
export const benMe = meAs(people.ben, { key: 'piapi', name: 'Piapi' });
export const carlaMe = meAs(people.carla, { key: 'bantayan', name: 'Bantayan' });

export const workUlid = '01JC4TASK0CA1NDAGAN0000T01';
export const chatChannel = `task.${workUlid}.${people.ben.ulid}`;
export const landmark = 'Tapat ng sari-sari store, asul na gate';
// Digits unlike the approximate area's, so a test can look for them anywhere they must not be.
export const workPin = { lat: 9.30187, lng: 123.29461 };

const category = categoriesExample.find((item) => item.key === 'cleaning') ?? categoriesExample[0]!;

const base: Omit<PublicTask, 'status' | 'my_role'> = {
  ulid: workUlid,
  title: 'Linis ng bakuran sa Calindagan',
  description:
    'Walisin at ipunin ang mga tuyong dahon sa bakuran, mga 40 square meters. May walis at sako dito.',
  category,
  points: 400,
  fee: 20,
  worker_receives: 380,
  barangay: { key: 'calindagan', name: 'Calindagan' },
  approx_location: { lat: 9.3008, lng: 123.2934, radius_m: 350 },
  distance_km: null,
  deadline_at: '2027-01-15T09:00:00Z',
  applicant_count: 0,
  applications_open: false,
  photos: [],
  poster: people.ana,
  my_application: null,
  proof_photos_required: true,
  started_at: null,
  proof_submitted_at: null,
  auto_release_at: null,
  completed_at: null,
  completed_by: null,
  worker: people.ben,
  work: { note: null, before_photos: [], after_photos: [] },
  chat_channel: chatChannel,
  cancel_request: null,
  dispute: null,
  created_at: '2027-01-13T01:00:00Z',
};

type Stamps = Partial<
  Pick<
    PublicTask,
    | 'started_at'
    | 'proof_submitted_at'
    | 'auto_release_at'
    | 'completed_at'
    | 'completed_by'
    | 'dispute'
    | 'rating'
  >
>;

const stamps: Partial<Record<TaskStatus, Stamps>> = {
  in_progress: { started_at: '2027-01-14T23:10:00Z' },
  proof_submitted: {
    started_at: '2027-01-14T23:10:00Z',
    proof_submitted_at: '2027-01-15T01:40:00Z',
    auto_release_at: '2027-01-16T01:40:00Z',
  },
  completed: {
    started_at: '2027-01-14T23:10:00Z',
    proof_submitted_at: '2027-01-15T01:40:00Z',
    auto_release_at: '2027-01-16T01:40:00Z',
    completed_at: '2027-01-15T03:05:00Z',
    completed_by: 'poster',
    rating: { mine: null, theirs: null, can_rate: true, rate_until: '2027-01-29T03:05:00Z' },
  },
  disputed: {
    started_at: '2027-01-14T23:10:00Z',
    proof_submitted_at: '2027-01-15T01:40:00Z',
    auto_release_at: null,
    dispute: {
      ulid: '01JC4D1SPVTE00000000000D01',
      status: 'awaiting_response',
      reason: 'not_done',
      opened_by: 'poster',
      response_due_at: '2027-01-16T02:15:00Z',
      decision_due_at: '2027-01-18T02:15:00Z',
    },
  },
};

export const exactLocation = {
  ...workPin,
  landmark,
  address_text: 'Purok 3, Calindagan',
};

export function workerTask(status: TaskStatus = 'assigned', extra: Partial<WorkerTask> = {}) {
  const task: WorkerTask = {
    ...base,
    status,
    my_role: 'worker',
    location: status === 'cancelled' ? undefined : exactLocation,
    ...stamps[status],
    ...extra,
  };
  if (status === 'cancelled' && !('location' in extra)) delete task.location;
  return task;
}

export function posterWorkTask(status: TaskStatus = 'assigned', extra: Partial<PosterTask> = {}) {
  const task: PosterTask = {
    ...base,
    status,
    my_role: 'poster',
    moderation: 'clean',
    location: exactLocation,
    applications_closed_reason: 'accepted',
    reopen_count: 0,
    checkin: { start_distance_m: null, proof_distance_m: null, flagged: false },
    no_start_cancel_at: '2027-01-15T09:00:00Z',
    cancel_reason: null,
    cancelled_at: null,
    ...stamps[status],
    ...extra,
  };
  return task;
}

// Ana's own task while it is still open, as the applicant list and the Pick sheet see it.
export function openPosterTask(extra: Partial<PosterTask> = {}) {
  return posterWorkTask('open', {
    applicant_count: 3,
    applications_open: true,
    applications_closed_reason: null,
    worker: null,
    work: null,
    chat_channel: null,
    no_start_cancel_at: null,
    ...extra,
  });
}

// The same open task as anyone else (Ben before applying) sees it: no pin, no party blocks.
export function openPublicTask(extra: Partial<WorkerTask> = {}) {
  return {
    ...base,
    status: 'open' as const,
    applicant_count: 3,
    applications_open: true,
    my_role: null,
    worker: null,
    work: null,
    chat_channel: null,
    ...extra,
  };
}

export function applicant(
  who: keyof typeof people,
  ulid: string,
  extra: Partial<Applicant> = {},
): Applicant {
  return {
    ulid,
    status: 'pending',
    note: {
      ana: 'Kaya ko po.',
      ben: 'Kaya ko po bukas ng umaga. May dala akong walis tingting at sako.',
      carla: 'Taga Bantayan lang po ako, malapit lang. Pwede ako kahit maaga.',
    }[who],
    earliest_start_at: '2027-01-14T23:00:00Z',
    distance_band: who === 'ben' ? 'under_1_km' : '1_3_km',
    category_done: who === 'ben' ? 3 : 1,
    shortlisted: false,
    photos: [],
    poster_questions: 0,
    worker_questions: 0,
    max_questions: 3,
    worker: { ...people[who], tasks_done: who === 'ben' ? 21 : 9 },
    created_at: '2027-01-13T05:12:00Z',
    decided_at: null,
    ...extra,
  };
}

export const benApplicationUlid = '01JC4APP0BEN0000000000AB01';
export const carlaApplicationUlid = '01JC4APP0CARMA000000000AC1';

export const applicants: Applicant[] = [
  applicant('ben', benApplicationUlid),
  applicant('carla', carlaApplicationUlid),
];

export function myApplication(extra: Partial<MyApplication> = {}): MyApplication {
  return {
    ulid: benApplicationUlid,
    status: 'pending',
    note: 'Kaya ko po bukas ng umaga.',
    earliest_start_at: '2027-01-14T23:00:00Z',
    photos: [],
    poster_questions: 0,
    worker_questions: 0,
    max_questions: 3,
    task: {
      ulid: workUlid,
      title: base.title,
      points: base.points,
      deadline_at: base.deadline_at,
    },
    created_at: '2027-01-13T05:12:00Z',
    decided_at: null,
    ...extra,
  };
}

export function card(status: TaskStatus, extra: Partial<MyTaskCard> = {}): MyTaskCard {
  return {
    ulid: workUlid,
    title: base.title,
    category,
    points: base.points,
    barangay: base.barangay,
    approx_location: base.approx_location,
    distance_km: null,
    deadline_at: base.deadline_at,
    applicant_count: 0,
    applications_open: status === 'open',
    cover_photo_url: null,
    poster: people.ana,
    is_mine: true,
    created_at: base.created_at,
    status,
    ...extra,
  };
}

export function message(
  ulid: string,
  from: ChatMessage['from'],
  body: string | null,
  createdAt: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    ulid,
    from,
    type: from === 'system' ? 'system' : extra.image_url ? 'image' : 'text',
    body,
    image_url: null,
    created_at: createdAt,
    ...extra,
  };
}

// Newest first, as GET /tasks/{ulid}/messages sends them.
export const thread: ChatMessage[] = [
  message('01JC4MSG00000000000000M005', 'worker', 'Nasa gate na po ako', '2027-01-14T23:13:00Z'),
  message(
    '01JC4MSG00000000000000M004',
    'poster',
    'Text me at [number hidden] if the gate is locked',
    '2027-01-14T23:12:00Z',
  ),
  message('01JC4MSG00000000000000M003', 'system', 'Ben started the task.', '2027-01-14T23:10:00Z'),
  message(
    '01JC4MSG00000000000000M002',
    'worker',
    'Sige po, bukas 7 AM ako darating.',
    '2027-01-14T10:10:00Z',
  ),
  message(
    '01JC4MSG00000000000000M001',
    'poster',
    'Hi Ben! Nasa likod ng bahay ang walis.',
    '2027-01-14T10:04:00Z',
  ),
];

export function chatPage(
  data: ChatMessage[] = thread,
  meta: Partial<ChatPage['meta']> = {},
): ChatPage {
  return { data, meta: { next_cursor: null, unread_count: 0, locked_at: null, ...meta } };
}

export const questions: Question[] = [
  { from: 'poster', body: 'May sariling walis ka ba?', created_at: '2027-01-13T06:02:00Z' },
  { from: 'worker', body: 'Opo, may dala po ako.', created_at: '2027-01-13T06:05:00Z' },
];

const page = <T>(data: T[]) => ({ data, meta: { next_cursor: null, per_page: 20 } });

// Default answers for every I6 endpoint; tests replace them with server.use(…) for other states.
export const workHandlers = [
  http.get(apiUrl('/me/tasks'), () => HttpResponse.json(page([card('assigned')]))),
  http.get(apiUrl('/me/jobs'), () =>
    HttpResponse.json(page([card('assigned', { is_mine: false })])),
  ),
  http.get(apiUrl('/me/applications'), () => HttpResponse.json(page([myApplication()]))),
  http.post(apiUrl('/tasks/:ulid/applications'), ({ request }) =>
    HttpResponse.json({ data: myApplication() }, { status: 201, headers: cors(request) }),
  ),
  http.get(apiUrl('/tasks/:ulid/applications'), () =>
    HttpResponse.json({
      data: applicants,
      meta: { sort: 'best_match', count: applicants.length, shortlist_count: 0, max_shortlist: 5 },
    }),
  ),
  http.post(apiUrl('/tasks/:ulid/applications/close'), () =>
    HttpResponse.json({
      data: openPosterTask({
        applications_open: false,
        applications_closed_reason: 'poster_closed',
      }),
    }),
  ),
  http.get(apiUrl('/applications/:ulid'), ({ params }) =>
    HttpResponse.json({
      data:
        params.ulid === benApplicationUlid
          ? applicants[0]
          : { ...applicants[1], ulid: params.ulid },
    }),
  ),
  http.delete(apiUrl('/applications/:ulid'), () => new HttpResponse(null, { status: 204 })),
  http.post(apiUrl('/applications/:ulid/shortlist'), async ({ request, params }) => {
    const { shortlisted } = (await request.json()) as { shortlisted: boolean };
    return HttpResponse.json({
      data: {
        ulid: params.ulid,
        shortlisted,
        shortlist_count: shortlisted ? 1 : 0,
        max_shortlist: 5,
      },
    });
  }),
  http.get(apiUrl('/applications/:ulid/messages'), () =>
    HttpResponse.json({
      data: questions,
      meta: { poster_questions: 1, worker_questions: 1, max_questions: 3 },
    }),
  ),
  http.post(apiUrl('/applications/:ulid/messages'), async ({ request }) => {
    const { body } = (await request.json()) as { body: string };
    return HttpResponse.json(
      {
        data: { from: 'poster', body, created_at: '2027-01-13T06:10:00Z' },
        meta: { poster_questions: 2, worker_questions: 1, max_questions: 3 },
      },
      { status: 201 },
    );
  }),
  http.post(apiUrl('/applications/:ulid/accept'), () =>
    HttpResponse.json({ data: posterWorkTask('assigned') }),
  ),
  http.post(apiUrl('/tasks/:ulid/withdraw'), () =>
    HttpResponse.json({ data: myApplication({ status: 'released' }) }),
  ),
  http.post(apiUrl('/tasks/:ulid/cancel'), () =>
    HttpResponse.json({ data: posterWorkTask('cancelled', { cancel_reason: 'poster_cancelled' }) }),
  ),
  http.post(apiUrl('/tasks/:ulid/start'), ({ request }) =>
    HttpResponse.json({ data: workerTask('in_progress') }, { headers: cors(request) }),
  ),
  http.post(apiUrl('/tasks/:ulid/proof'), ({ request }) =>
    HttpResponse.json({ data: workerTask('proof_submitted') }, { headers: cors(request) }),
  ),
  http.post(apiUrl('/tasks/:ulid/confirm'), () =>
    HttpResponse.json({ data: posterWorkTask('completed') }),
  ),
  http.post(apiUrl('/tasks/:ulid/cancel-request'), () =>
    HttpResponse.json({
      data: posterWorkTask('assigned', {
        cancel_request: {
          requested_by: 'poster',
          requested_at: '2027-01-14T22:52:00Z',
          cooldown_until: null,
        },
      }),
    }),
  ),
  http.post(apiUrl('/tasks/:ulid/cancel-request/accept'), () =>
    HttpResponse.json({ data: posterWorkTask('cancelled', { cancel_reason: 'mutual' }) }),
  ),
  http.delete(apiUrl('/tasks/:ulid/cancel-request'), () =>
    HttpResponse.json({ data: posterWorkTask('assigned') }),
  ),
  http.get(apiUrl('/tasks/:ulid/messages'), () => HttpResponse.json(chatPage())),
  http.post(apiUrl('/tasks/:ulid/messages'), async ({ request }) => {
    const type = request.headers.get('Content-Type') ?? '';
    if (type.includes('multipart/form-data')) {
      const form = await request.formData();
      return HttpResponse.json(
        {
          data: message(
            '01JC4MSG00000000000000M010',
            'worker',
            (form.get('body') as string | null) ?? null,
            '2027-01-14T23:20:00Z',
            {
              type: 'image',
              image_url: `http://localhost:8000/api/v1/tasks/${workUlid}/messages/01JC4MSG00000000000000M010/image?signature=s`,
            },
          ),
        },
        { status: 201, headers: cors(request) },
      );
    }
    const { body } = (await request.json()) as { body: string };
    return HttpResponse.json(
      { data: message('01JC4MSG00000000000000M011', 'worker', body, '2027-01-14T23:21:00Z') },
      { status: 201 },
    );
  }),
  http.post(apiUrl('/tasks/:ulid/messages/read'), () =>
    HttpResponse.json({ data: { unread_count: 0 } }),
  ),
  http.post(`${import.meta.env.VITE_API_URL}/api/broadcasting/auth`, () =>
    HttpResponse.json({ auth: 'e2e-key:signature' }),
  ),
];
