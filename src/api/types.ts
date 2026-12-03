export type Language = 'en' | 'fil';

export type MissingField = 'display_name' | 'photo' | 'barangay' | 'bio';

export type PostBlockedReason =
  | 'consent_required'
  | 'tier_too_low'
  | 'reverify_required'
  | 'dormant_review'
  | 'suspended'
  | 'closed';

export type Me = {
  ulid: string;
  phone: string;
  display_name: string | null;
  photo_url: string | null;
  bio: string | null;
  language: Language;
  barangay: { key: string; name: string } | null;
  tier: 0 | 1 | 2;
  status: 'active' | 'suspended' | 'closed';
  suspended_reason: string | null;
  profile_complete: boolean;
  missing: MissingField[];
  skills: { key: string; label: string }[];
  reverify_required: boolean;
  can_post: boolean;
  post_blocked_reason: PostBlockedReason | null;
  verification: { status: 'pending' | 'approved' | 'rejected' } | null;
  consent: {
    required: boolean;
    terms_version: string;
    privacy_version: string;
    accepted_at: string | null;
  };
  stats: {
    rating_avg: string;
    rating_count: number;
    tasks_done: number;
    tasks_posted: number;
    standing: number;
  };
  created_at: string;
};

export type OtpRequested = { expires_in: number; resend_in: number };

export type SignedIn = { is_new: boolean; csrf_token: string; user: Me };

export type Barangay = { key: string; name: string };

export type Category = { key: string; label: string; icon: string };
