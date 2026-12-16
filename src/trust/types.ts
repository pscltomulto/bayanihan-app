export type Rating = {
  ulid: string;
  stars: number;
  comment: string | null;
  role_of_rated: 'worker' | 'poster';
  visible: boolean;
  created_at: string;
};

export type RatingBlock = {
  mine: Rating | null;
  theirs: Rating | null;
  can_rate: boolean;
  rate_until: string;
};

export type DisputeReason =
  'not_done' | 'poor_quality' | 'no_show' | 'wrong_task' | 'unsafe' | 'other';

export type DisputeOutcome = 'release_worker' | 'refund_poster' | 'split';

export type Evidence = { ulid: string; url: string; created_at: string };

export type Dispute = {
  ulid: string;
  task_ulid: string;
  reason: DisputeReason;
  status: 'awaiting_response' | 'open' | 'resolved';
  opened_by: 'poster' | 'worker';
  statements: { poster: string | null; worker: string | null };
  evidence: { poster: Evidence[]; worker: Evidence[] };
  response_due_at: string;
  decision_due_at: string;
  outcome: DisputeOutcome | null;
  worker_share: number | null;
  admin_note: string | null;
  resolved_at: string | null;
  created_at: string;
};

export type ReportType = 'task' | 'user' | 'chat_message' | 'rating';

export type ReportReason =
  'scam' | 'prohibited' | 'harassment' | 'fake' | 'spam' | 'unsafe' | 'other';

export type Report = {
  type: ReportType;
  target: string;
  reason: ReportReason;
  status: string;
  created_at: string;
};
