import {
  Bell,
  Camera,
  CircleCheck,
  CircleX,
  Clock,
  Flag,
  Gauge,
  Megaphone,
  MessageCircle,
  Play,
  Send,
  ShieldCheck,
  Smartphone,
  Star,
  TriangleAlert,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { noticeKinds, type Notice, type NoticeKind } from './types';

type Opens = (task: string) => string;

const applicants: Opens = (task) => `/tasks/${task}/applicants`;
const taskPage: Opens = (task) => `/tasks/${task}`;

// Notices link only by task_ulid (gap L22): task notices open the task's own screens, the rest by kind.
const table: Record<NoticeKind, { icon: LucideIcon; task?: Opens; to?: string; sheet?: true }> = {
  new_applicant: { icon: Users, task: applicants },
  applications_full: { icon: Users, task: applicants },
  question_received: { icon: MessageCircle, task: applicants },
  applicant_withdrew: { icon: Users, task: applicants },
  pick_reminder: { icon: Clock, task: applicants },
  accepted: { icon: Users, task: taskPage },
  // The task page is 404 to someone not picked, so this opens their closed applications.
  not_selected: { icon: CircleX, to: '/my-tasks?tab=applied&show=closed' },
  task_started: { icon: Play, task: taskPage },
  proof_submitted: { icon: Camera, task: taskPage },
  auto_release_soon: { icon: Clock, task: taskPage },
  completed: { icon: CircleCheck, task: taskPage },
  cancelled: { icon: CircleX, task: taskPage },
  task_reopened: { icon: Undo2, task: applicants },
  task_expired: { icon: Clock, task: taskPage },
  new_message: { icon: MessageCircle, task: (task) => `/tasks/${task}/chat` },
  dispute_opened: { icon: Flag, task: taskPage },
  dispute_resolved: { icon: Flag, task: taskPage },
  cash_in_paid: { icon: Wallet, to: '/wallet' },
  cash_out_paid: { icon: Send, to: '/wallet' },
  cash_out_failed: { icon: TriangleAlert, to: '/wallet' },
  verification_result: { icon: ShieldCheck, to: '/verify/status' },
  rate_reminder: { icon: Star, task: taskPage },
  new_sign_in: { icon: ShieldCheck, sheet: true },
  standing_lowered: { icon: Gauge, to: '/me/standing' },
  cancel_requested: { icon: Undo2, task: taskPage },
  account_warning: { icon: Megaphone, sheet: true },
  payout_account_added: { icon: Smartphone, to: '/wallet/accounts' },
};

export function isKnown(kind: string): kind is NoticeKind {
  return (noticeKinds as readonly string[]).includes(kind);
}

export function kindOf(kind: string) {
  return isKnown(kind) ? { known: true, icon: table[kind].icon } : { known: false, icon: Bell };
}

export type Target = { to: string } | { sheet: 'new_sign_in' | 'account_warning' } | null;

export function opens(notice: Notice): Target {
  if (!isKnown(notice.kind)) return null;
  const entry = table[notice.kind];
  if (entry.sheet) return { sheet: notice.kind as 'new_sign_in' | 'account_warning' };
  if (entry.to) return { to: entry.to };
  return entry.task && notice.task_ulid ? { to: entry.task(notice.task_ulid) } : null;
}
