import { Bell } from 'lucide-react';
import { describe, expect, test } from 'vitest';
import { en } from '@/i18n/en';
import { gutterTask, notice } from '@/test/msw/me';
import { kindOf, opens } from './kinds';
import { noticeKinds } from './types';

const task = `/tasks/${gutterTask}`;

const expected: Record<string, ReturnType<typeof opens>> = {
  new_applicant: { to: `${task}/applicants` },
  applications_full: { to: `${task}/applicants` },
  question_received: { to: task },
  applicant_withdrew: { to: `${task}/applicants` },
  pick_reminder: { to: `${task}/applicants` },
  accepted: { to: task },
  not_selected: { to: '/my-tasks?tab=applied&show=closed' },
  task_started: { to: task },
  proof_submitted: { to: task },
  auto_release_soon: { to: task },
  completed: { to: task },
  cancelled: { to: task },
  task_reopened: { to: task },
  task_expired: { to: task },
  new_message: { to: `${task}/chat` },
  dispute_opened: { to: task },
  dispute_resolved: { to: task },
  cash_in_paid: { to: '/wallet' },
  cash_out_paid: { to: '/wallet' },
  cash_out_failed: { to: '/wallet' },
  verification_result: { to: '/verify/status' },
  rate_reminder: { to: task },
  new_sign_in: { sheet: 'new_sign_in' },
  standing_lowered: { to: '/me/standing' },
  cancel_requested: { to: task },
  account_warning: { sheet: 'account_warning' },
  payout_account_added: { to: '/wallet/accounts' },
};

describe('where each notice opens', () => {
  test.each(noticeKinds.map((kind) => [kind]))('%s', (kind) => {
    expect(opens(notice(kind))).toEqual(expected[kind]);
    expect(kindOf(kind).icon).not.toBe(Bell);
    expect(en.notice.kind[kind]).toBeTruthy();
  });

  test('an unknown kind opens nothing and has a plain bell', () => {
    expect(opens(notice('something_new'))).toBeNull();
    expect(kindOf('something_new').icon).toBe(Bell);
  });

  test('a task notice without its task opens nothing rather than a broken address', () => {
    expect(opens(notice('accepted', { task_ulid: null }))).toBeNull();
  });

  test('the table names all 27 kinds and only those', () => {
    expect(Object.keys(expected).sort()).toEqual([...noticeKinds].sort());
  });
});
