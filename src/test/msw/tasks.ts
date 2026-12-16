// Fake Dumaguete data in the shapes of ../bayanihan-api/docs/api/openapi.yaml (GET /tasks, /tasks/{ulid},
// /tasks/quote, /users/{ulid}, /users/{ulid}/ratings, /wallet). No real people or places beyond barangay names.
import type {
  FeedTask,
  Page,
  PosterTask,
  PublicProfile,
  PublicTask,
  Quote,
  Review,
  UserBlock,
  Wallet,
} from '@/tasks/types';
import { categoriesExample } from './fixtures';

const category = (key: string) => categoriesExample.find((item) => item.key === key)!;

export const posters: Record<string, UserBlock> = {
  ana: {
    ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6A',
    display_name: 'Ana R.',
    photo_url: null,
    verified: true,
    rating_avg: '4.8',
    rating_count: 12,
  },
  ben: {
    ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6B',
    display_name: 'Ben S.',
    photo_url: null,
    verified: false,
    rating_avg: '4.6',
    rating_count: 7,
  },
  carmela: {
    ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6C',
    display_name: 'Carmela D.',
    photo_url: null,
    verified: true,
    rating_avg: '5.0',
    rating_count: 3,
  },
  rodel: {
    ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6D',
    display_name: 'Rodel T.',
    photo_url: null,
    verified: false,
    rating_avg: '0.0',
    rating_count: 0,
  },
};

function feedTask(
  ulid: string,
  title: string,
  categoryKey: string,
  points: number,
  barangay: { key: string; name: string },
  approx: { lat: number; lng: number },
  deadline: string,
  poster: UserBlock,
  extra: Partial<FeedTask> = {},
): FeedTask {
  return {
    ulid,
    title,
    category: category(categoryKey),
    points,
    barangay,
    approx_location: { ...approx, radius_m: 350 },
    distance_km: null,
    deadline_at: deadline,
    applicant_count: 0,
    applications_open: true,
    cover_photo_url: null,
    poster,
    is_mine: false,
    created_at: '2026-11-25T01:00:00Z',
    ...extra,
  };
}

export const feedTasks: FeedTask[] = [
  feedTask(
    '01JBF6Q2M8R4T6V8X0Z2B4D6F1',
    'Carry groceries from Lee Plaza to my house',
    'errands_delivery',
    250,
    { key: 'piapi', name: 'Piapi' },
    { lat: 9.3368, lng: 123.3054 },
    '2027-01-14T09:00:00Z',
    posters.ana!,
    { applicant_count: 2 },
  ),
  feedTask(
    '01JBF6Q2M8R4T6V8X0Z2B4D6F2',
    'Fix a leaking kitchen faucet',
    'plumbing',
    600,
    { key: 'daro', name: 'Daro' },
    { lat: 9.2768, lng: 123.3054 },
    '2027-01-15T01:00:00Z',
    posters.ben!,
    { applicant_count: 4 },
  ),
  feedTask(
    '01JBF6Q2M8R4T6V8X0Z2B4D6F3',
    'Wash and fold two loads of laundry',
    'laundry',
    350,
    { key: 'bantayan', name: 'Bantayan' },
    { lat: 9.3248, lng: 123.2814 },
    '2027-01-16T04:00:00Z',
    posters.carmela!,
  ),
  feedTask(
    '01JBF6Q2M8R4T6V8X0Z2B4D6F4',
    'Trim the hedge and sweep the yard',
    'gardening',
    500,
    { key: 'calindagan', name: 'Calindagan' },
    { lat: 9.3008, lng: 123.2934 },
    '2027-01-17T04:00:00Z',
    posters.rodel!,
  ),
];

export const nearFeedTasks: FeedTask[] = feedTasks.map((task, index) => ({
  ...task,
  distance_km: [0.4, 1.2, 2.1, 2.6][index]!,
}));

export function feedPage(data: FeedTask[], nextCursor: string | null = null): Page<FeedTask> {
  return { data, meta: { next_cursor: nextCursor, per_page: 20 } };
}

export const carWashTask = feedTask(
  '01JBF6Q2M8R4T6V8X0Z2B4D6F8',
  'Hugas ng kotse sa Rizal Boulevard',
  'car_wash',
  300,
  { key: 'daro', name: 'Daro' },
  { lat: 9.3088, lng: 123.307 },
  '2027-01-18T09:00:00Z',
  posters.ana!,
);

export const taskDetail: PublicTask = {
  ulid: '01JBF6Q2M8R4T6V8X0Z2B4D6F2',
  title: 'Fix a leaking kitchen faucet',
  description:
    'The faucet under the kitchen sink drips all day. Bring your own tools if you can; I have a new washer ready.',
  category: category('plumbing'),
  points: 600,
  fee: 30,
  worker_receives: 570,
  barangay: { key: 'daro', name: 'Daro' },
  approx_location: { lat: 9.2768, lng: 123.3054, radius_m: 350 },
  distance_km: null,
  deadline_at: '2027-01-15T01:00:00Z',
  status: 'open',
  applicant_count: 4,
  applications_open: true,
  photos: [
    { url: 'http://localhost:8000/storage/tasks/01JBF6Q2M8R4T6V8X0Z2B4D6F2/a.jpg', sort: 0 },
    { url: 'http://localhost:8000/storage/tasks/01JBF6Q2M8R4T6V8X0Z2B4D6F2/b.jpg', sort: 1 },
  ],
  poster: posters.ben!,
  my_role: null,
  my_application: null,
  proof_photos_required: true,
  started_at: null,
  proof_submitted_at: null,
  auto_release_at: null,
  completed_at: null,
  completed_by: null,
  worker: null,
  work: null,
  chat_channel: null,
  cancel_request: null,
  dispute: null,
  created_at: '2026-11-25T01:00:00Z',
};

// The pin's digits are deliberately unlike the approximate area's, so a test can look for them in the page.
export const exactPin = { lat: 9.27913, lng: 123.30871 };

export const posterTask: PosterTask = {
  ...taskDetail,
  ulid: '01JBF6Q2M8R4T6V8X0Z2B4D6P1',
  title: 'Clean the roof gutter before the rains',
  description:
    'One-storey house, about 12 m of gutter along the front. Ladder and gloves are here. Please bag the leaves.',
  category: category('repairs'),
  points: 400,
  fee: 20,
  worker_receives: 380,
  barangay: { key: 'calindagan', name: 'Calindagan' },
  approx_location: { lat: 9.3008, lng: 123.2934, radius_m: 350 },
  applicant_count: 0,
  photos: [],
  poster: {
    ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6T',
    display_name: 'Maria Santos',
    photo_url: null,
    verified: false,
    rating_avg: '0.0',
    rating_count: 0,
  },
  my_role: 'poster',
  moderation: 'clean',
  location: { ...exactPin, landmark: 'Green gate across the chapel', address_text: 'Purok 2' },
  work: { note: null, before_photos: [], after_photos: [] },
  applications_closed_reason: null,
  reopen_count: 0,
  checkin: { start_distance_m: null, proof_distance_m: null, flagged: false },
  no_start_cancel_at: null,
  cancel_reason: null,
  cancelled_at: null,
};

export const quoteExample: Quote = {
  points: 400,
  fee: 20,
  worker_receives: 380,
  available: 1250,
  max_points: 1000,
};

export const walletExample: Wallet = {
  available: 1250,
  locked: 300,
  pending_cash_out: 0,
  payments_live: true,
  cash_in: { allowed: true, blocked_reason: null, min: 50, max: 10000, left_today: 18750 },
  cash_out: { allowed: true, blocked_reason: null, min: 100, max: 10000, fee: 15, left_today: 1 },
};

export const profileExample: PublicProfile = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6G',
  display_name: 'Grace L.',
  photo_url: null,
  bio: 'Teacher on weekdays. I help with tutoring, errands and laundry around Taclobo and Piapi.',
  barangay: { key: 'taclobo', name: 'Taclobo' },
  verified: true,
  rating_avg: '4.9',
  rating_count: 21,
  tasks_done: 18,
  tasks_posted: 5,
  member_since: '2026-10-23T05:12:00Z',
};

export const reviewsExample: Review[] = [
  {
    ulid: '01JBH2K4M6N8P0Q2R4S6T8V0W1',
    stars: 5,
    comment: 'Dumating on time, ang limpyo ng trabaho. Salamat!',
    role_of_rated: 'worker',
    from: { ...posters.ana!, verified: false },
    created_at: '2026-11-20T07:00:00Z',
  },
  {
    ulid: '01JBH2K4M6N8P0Q2R4S6T8V0W2',
    stars: 5,
    comment: 'Clear instructions and paid right after.',
    role_of_rated: 'poster',
    from: { ...posters.ben!, display_name: 'Joy P.', ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6J' },
    created_at: '2026-11-12T07:00:00Z',
  },
  {
    ulid: '01JBH2K4M6N8P0Q2R4S6T8V0W3',
    stars: 4,
    comment: 'Good job on the faucet, took a bit longer than planned.',
    role_of_rated: 'worker',
    from: posters.ben!,
    created_at: '2026-11-03T07:00:00Z',
  },
];

export const taskErrors = {
  notFound: { message: 'Resource not found.', code: 'NOT_FOUND', errors: {} },
  badCursor: {
    message: 'The cursor is not valid for this list.',
    code: 'VALIDATION_FAILED',
    errors: { cursor: ['The cursor is not valid for this list.'] },
  },
  serverError: { message: 'Server Error', code: 'SERVER_ERROR', errors: {} },
  insufficient: {
    message: 'Not enough points for this operation.',
    code: 'INSUFFICIENT_POINTS',
    errors: {},
  },
  limitReached: {
    message: 'You already have 5 open tasks.',
    code: 'LIMIT_REACHED',
    errors: { limit: 'max_open_tasks_per_user', max: 5 },
  },
  reviewPending: {
    message: 'Your account is being reviewed. You can post again once the review is done.',
    code: 'ACCOUNT_REVIEW_PENDING',
    errors: { reason: 'dormant_review' },
  },
  suspended: { message: 'This account is suspended.', code: 'ACCOUNT_SUSPENDED', errors: {} },
  idempotencyConflict: {
    message: 'This idempotency key was already used for a different operation.',
    code: 'IDEMPOTENCY_CONFLICT',
    errors: {},
  },
  contentBlocked: {
    message: 'This post contains words that are not allowed.',
    code: 'CONTENT_BLOCKED',
    errors: { fields: ['description'] },
  },
  outsideArea: {
    message: 'That spot is outside the area we serve.',
    code: 'OUTSIDE_SERVICE_AREA',
    errors: {},
  },
  titleTooShort: {
    message: 'The title field must be at least 5 characters.',
    code: 'VALIDATION_FAILED',
    errors: {
      title: ['The title field must be at least 5 characters.'],
      description: ['The description field must be at least 20 characters.'],
    },
  },
  pointsTooLow: {
    message: 'Offer at least 50 points.',
    code: 'VALIDATION_FAILED',
    errors: { points: ['Offer at least 50 points.'] },
  },
  overTier: {
    message: 'Your account tier can offer up to 1,000 points.',
    code: 'POINTS_OVER_TIER_LIMIT',
    errors: { points: ['Your account tier can offer up to 1,000 points.'], max: 1000 },
  },
};
