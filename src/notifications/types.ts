// App\Enums\NotificationKind on the API.
export const noticeKinds = [
  'new_applicant',
  'applications_full',
  'question_received',
  'applicant_withdrew',
  'pick_reminder',
  'accepted',
  'not_selected',
  'task_started',
  'proof_submitted',
  'auto_release_soon',
  'completed',
  'cancelled',
  'task_reopened',
  'task_expired',
  'new_message',
  'dispute_opened',
  'dispute_resolved',
  'cash_in_paid',
  'cash_out_paid',
  'cash_out_failed',
  'verification_result',
  'rate_reminder',
  'new_sign_in',
  'standing_lowered',
  'cancel_requested',
  'account_warning',
  'payout_account_added',
] as const;

export type NoticeKind = (typeof noticeKinds)[number];

export type Notice = {
  id: string;
  kind: string;
  title: string | null;
  body: string | null;
  task_ulid: string | null;
  reason: 'poster_cancelled' | 'worker_dropout' | null;
  standing: number | null;
  read_at: string | null;
  created_at: string;
};

export type NoticePage = {
  data: Notice[];
  meta: { next_cursor: string | null; per_page: number; unread_count: number };
};
