import type { Barangay, Category } from '@/api/types';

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
  created_at: string;
};

export type ExactLocation = {
  lat: number;
  lng: number;
  landmark: string | null;
  address_text: string | null;
};

export type PosterTask = PublicTask & {
  my_role: 'poster';
  moderation: 'clean' | 'held' | 'hidden';
  location: ExactLocation;
};

export type TaskDetail = PublicTask | PosterTask;

export function isPosterTask(task: TaskDetail): task is PosterTask {
  return task.my_role === 'poster' && 'location' in task;
}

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
};
