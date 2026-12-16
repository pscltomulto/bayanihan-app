import type { Barangay, Category } from '@/api/types';
import type { RatingBlock } from '@/trust/types';
import type { CashOutGate } from '@/wallet/types';

export type UserBlock = {
  ulid: string;
  display_name: string | null;
  photo_url: string | null;
  verified: boolean;
  rating_avg: string;
  rating_count: number;
};

export type ApproxLocation = { lat: number; lng: number; radius_m: number };

export type FeedTask = {
  ulid: string;
  title: string;
  category: Category;
  points: number;
  barangay: Barangay;
  approx_location: ApproxLocation;
  distance_km: number | null;
  deadline_at: string;
  applicant_count: number;
  applications_open: boolean;
  cover_photo_url: string | null;
  poster: UserBlock;
  is_mine: boolean;
  created_at: string;
};

export type Page<T> = { data: T[]; meta: { next_cursor: string | null; per_page: number } };

export type TaskPhoto = { url: string; sort: number };

export type ApplicationStatus =
  'pending' | 'accepted' | 'not_selected' | 'withdrawn' | 'expired' | 'released';

export type TaskStatus =
  'open' | 'assigned' | 'in_progress' | 'proof_submitted' | 'disputed' | 'completed' | 'cancelled';

export type WorkBlock = {
  note: string | null;
  before_photos: TaskPhoto[];
  after_photos: TaskPhoto[];
};

export type CancelRequest = {
  requested_by: 'poster' | 'worker' | null;
  requested_at: string | null;
  cooldown_until: string | null;
};

export type DisputeBlock = {
  ulid: string;
  status: string;
  reason: string;
  opened_by: 'poster' | 'worker';
  response_due_at: string;
  decision_due_at: string;
};

// What anyone signed in may be sent. It has no exact pin by design (golden rule 7).
export type PublicTask = {
  ulid: string;
  title: string;
  description: string;
  category: Category;
  points: number;
  fee: number;
  worker_receives: number;
  barangay: Barangay;
  approx_location: ApproxLocation;
  distance_km: number | null;
  deadline_at: string;
  status: TaskStatus;
  applicant_count: number;
  applications_open: boolean;
  photos: TaskPhoto[];
  poster: UserBlock;
  my_role: 'poster' | 'worker' | null;
  my_application: { ulid: string; status: ApplicationStatus } | null;
  proof_photos_required: boolean;
  started_at: string | null;
  proof_submitted_at: string | null;
  auto_release_at: string | null;
  completed_at: string | null;
  completed_by: 'poster' | 'system' | null;
  // The rest is sent to the poster and the picked worker only; null for everyone else.
  worker: UserBlock | null;
  work: WorkBlock | null;
  chat_channel: string | null;
  cancel_request: CancelRequest | null;
  dispute: DisputeBlock | null;
  // Sent to the two parties once the task is completed.
  rating?: RatingBlock | null;
  created_at: string;
};

export type ExactLocation = {
  lat: number;
  lng: number;
  landmark: string | null;
  address_text: string | null;
};

export type Checkin = {
  start_distance_m: number | null;
  proof_distance_m: number | null;
  flagged: boolean;
};

export type PosterTask = PublicTask & {
  my_role: 'poster';
  moderation: 'clean' | 'held' | 'hidden';
  location: ExactLocation;
  applications_closed_reason: 'full' | 'poster_closed' | 'accepted' | null;
  reopen_count: number;
  checkin: Checkin;
  no_start_cancel_at: string | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
};

// The picked worker gets the exact pin only until the API hides it again.
export type WorkerTask = PublicTask & { my_role: 'worker'; location?: ExactLocation };

export type TaskDetail = PublicTask | PosterTask | WorkerTask;

export function isPosterTask(task: TaskDetail): task is PosterTask {
  return task.my_role === 'poster' && 'location' in task;
}

export type MyTaskCard = FeedTask & { status: TaskStatus; moderation?: PosterTask['moderation'] };

export type DistanceBand = 'under_1_km' | '1_3_km' | '3_5_km' | 'over_5_km' | null;

export type QuestionCounts = {
  poster_questions: number;
  worker_questions: number;
  max_questions: number;
};

export type Applicant = QuestionCounts & {
  ulid: string;
  status: ApplicationStatus;
  note: string | null;
  earliest_start_at: string;
  distance_band: DistanceBand;
  category_done: number;
  shortlisted: boolean;
  photos: TaskPhoto[];
  worker: (UserBlock & { tasks_done: number }) | null;
  created_at: string;
  decided_at: string | null;
};

export type MyApplication = QuestionCounts & {
  ulid: string;
  status: ApplicationStatus;
  note: string | null;
  earliest_start_at: string;
  photos: TaskPhoto[];
  task: { ulid: string; title: string; points: number; deadline_at: string };
  created_at: string;
  decided_at: string | null;
};

export type Question = { from: 'poster' | 'worker'; body: string; created_at: string };

export type ChatMessage = {
  ulid: string;
  from: 'poster' | 'worker' | 'system';
  type: string;
  body: string | null;
  image_url: string | null;
  created_at: string;
};

export type ChatPage = {
  data: ChatMessage[];
  meta: { next_cursor: string | null; unread_count: number; locked_at: string | null };
};

export type Quote = {
  points: number;
  fee: number;
  worker_receives: number;
  available: number;
  max_points: number;
};

export type PublicProfile = {
  ulid: string;
  display_name: string | null;
  photo_url: string | null;
  bio: string | null;
  barangay: Barangay | null;
  verified: boolean;
  rating_avg: string;
  rating_count: number;
  tasks_done: number;
  tasks_posted: number;
  member_since: string;
};

export type Review = {
  ulid: string;
  stars: number;
  comment: string | null;
  role_of_rated: 'worker' | 'poster';
  from: UserBlock;
  created_at: string;
};

export type CashBlocked =
  | 'payments_not_live'
  | 'tier_too_low'
  | 'suspended'
  | 'under_review'
  | 'reverify_required'
  | 'limit_reached'
  | 'no_payout_account';

export type Wallet = {
  available: number;
  locked: number;
  pending_cash_out: number;
  payments_live: boolean;
  cash_in: {
    allowed: boolean;
    blocked_reason: CashBlocked | null;
    min: number;
    max: number;
    left_today: number;
  };
  cash_out: CashOutGate;
};
