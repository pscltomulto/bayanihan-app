// I7 stand-ins for ratings, disputes and reports, shaped from RatingResource, TaskResource's rating block,
// DisputeResource and ReportResource. Fake Dumaguete people only (Ana R., Ben S.).
import { http, HttpResponse } from 'msw/http';
import type { Dispute, Rating, RatingBlock, Report } from '@/trust/types';
import { apiUrl, cors } from './handlers';
import { workUlid } from './work';

export const disputeUlid = '01JC4D1SPVTE00000000000D01';

export function rating(extra: Partial<Rating> = {}): Rating {
  return {
    ulid: '01JC4RAT1NG0ANA000000000R1',
    stars: 4,
    comment: 'Maayos at mabilis. Salamat!',
    role_of_rated: 'worker',
    visible: false,
    created_at: '2027-01-15T03:10:00Z',
    ...extra,
  };
}

export function ratingBlock(extra: Partial<RatingBlock> = {}): RatingBlock {
  return {
    mine: null,
    theirs: null,
    can_rate: true,
    rate_until: '2027-01-29T03:05:00Z',
    ...extra,
  };
}

const evidenceUrl = (side: string, n: number) =>
  `http://localhost:8000/api/v1/disputes/${disputeUlid}/evidence/01JC4EV1DENCE${side}0000000${n}?signature=x`;

export function dispute(extra: Partial<Dispute> = {}): Dispute {
  return {
    ulid: disputeUlid,
    task_ulid: workUlid,
    reason: 'not_done',
    status: 'awaiting_response',
    opened_by: 'poster',
    statements: {
      poster: 'Kalahati lang ng bakuran ang nalinis. Naiwan pa ang mga dahon sa likod.',
      worker: null,
    },
    evidence: {
      poster: [
        {
          ulid: '01JC4EV1DENCEP00000000E001',
          url: evidenceUrl('P', 1),
          created_at: '2027-01-15T02:15:00Z',
        },
      ],
      worker: [],
    },
    response_due_at: '2027-01-16T02:15:00Z',
    decision_due_at: '2027-01-18T02:15:00Z',
    outcome: null,
    worker_share: null,
    admin_note: null,
    resolved_at: null,
    created_at: '2027-01-15T02:15:00Z',
    ...extra,
  };
}

export function report(extra: Partial<Report> = {}): Report {
  return {
    type: 'task',
    target: workUlid,
    reason: 'scam',
    status: 'open',
    created_at: '2027-01-15T04:00:00Z',
    ...extra,
  };
}

export const trustErrors = {
  alreadyRated: {
    message: 'You already rated this task.',
    code: 'ALREADY_RATED',
    errors: { rated_at: '2027-01-15T03:10:00Z' },
  },
  ratingClosed: {
    message: 'The rating window has closed.',
    code: 'RATING_CLOSED',
    errors: { rate_until: '2027-01-29T03:05:00Z' },
  },
  notCompleted: {
    message: 'This task cannot be rated yet.',
    code: 'INVALID_TRANSITION',
    errors: {},
  },
  contentBlocked: {
    message: 'This contains words that are not allowed.',
    code: 'CONTENT_BLOCKED',
    errors: { fields: ['comment'] },
  },
  starsInvalid: {
    message: 'The stars field must be between 1 and 5.',
    code: 'VALIDATION_FAILED',
    errors: { stars: ['The stars field must be between 1 and 5.'] },
  },
  windowClosed: {
    message: 'The time to report a problem has passed.',
    code: 'DISPUTE_WINDOW_CLOSED',
    errors: { auto_release_at: '2027-01-16T01:40:00Z' },
  },
  statementGiven: {
    message: 'You already gave your side.',
    code: 'STATEMENT_ALREADY_GIVEN',
    errors: {},
  },
  resolved: { message: 'This dispute was already decided.', code: 'DISPUTE_RESOLVED', errors: {} },
  tooManyPhotos: {
    message: 'Each side can add up to 4 photos. You have 1 left.',
    code: 'VALIDATION_FAILED',
    errors: { photos: ['Each side can add up to 4 photos. You have 1 left.'] },
  },
  statementShort: {
    message: 'The statement field must be at least 10 characters.',
    code: 'VALIDATION_FAILED',
    errors: { statement: ['The statement field must be at least 10 characters.'] },
  },
  badTarget: {
    message: 'That can’t be reported.',
    code: 'VALIDATION_FAILED',
    errors: { target: ['That can’t be reported.'] },
  },
};

export const trustHandlers = [
  http.post(apiUrl('/tasks/:ulid/rating'), async ({ request }) => {
    const body = (await request.json()) as { stars: number; comment: string | null };
    return HttpResponse.json(
      { data: rating({ stars: body.stars, comment: body.comment }) },
      { status: 201 },
    );
  }),
  http.post(apiUrl('/tasks/:ulid/dispute'), ({ request }) =>
    HttpResponse.json({ data: dispute() }, { status: 201, headers: cors(request) }),
  ),
  http.get(apiUrl('/disputes/:ulid'), () => HttpResponse.json({ data: dispute() })),
  http.post(apiUrl('/disputes/:ulid/statement'), ({ request }) =>
    HttpResponse.json(
      {
        data: dispute({
          status: 'open',
          statements: { poster: dispute().statements.poster, worker: 'Natapos ko po lahat.' },
        }),
      },
      { headers: cors(request) },
    ),
  ),
  http.post(apiUrl('/disputes/:ulid/evidence'), ({ request }) =>
    HttpResponse.json({ data: dispute() }, { headers: cors(request) }),
  ),
  http.post(apiUrl('/reports'), async ({ request }) => {
    const body = (await request.json()) as Pick<Report, 'type' | 'target' | 'reason'>;
    return HttpResponse.json({ data: report(body) }, { status: 201 });
  }),
];
