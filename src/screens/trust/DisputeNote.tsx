import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { dockClass } from '@/components/dock';
import { sentAt } from '@/lib/format';
import { useNowUntil } from '@/lib/useNowUntil';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import type { PartyTask } from '@/screens/task/WorkView';
import { firstName, points } from '@/tasks/format';
import { disputeQuery } from '@/trust/disputes';

const lastHoursMs = 2 * 3_600_000;

function hoursMinutes(ms: number) {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} m` : `${minutes} m`;
}

const link = 'mt-2 inline-flex min-h-11 items-center font-bold text-pri-ink';

// The task page while a problem is open: who is waiting on whom, and until when.
export function DisputeNote({ task }: { task: PartyTask }) {
  const { t } = useTranslation();
  const block = task.dispute;
  const poster = task.my_role === 'poster';
  const posterName = firstName(task.poster?.display_name);
  const workerName = firstName(task.worker?.display_name);
  const due = block ? Date.parse(block.response_due_at) : null;
  const now = useNowUntil(due, due ? due - lastHoursMs : null);
  const awaiting = block?.status === 'awaiting_response';
  const dispute = useQuery({ ...disputeQuery(block?.ulid ?? ''), enabled: !!block && !poster });
  if (task.status !== 'disputed' || !block) return null;

  const left = (due ?? 0) - now;
  const overdue = awaiting && left <= 0;
  const late = awaiting && !overdue && left <= lastHoursMs;
  const see = (
    <Link to={`/disputes/${block.ulid}`} className={link}>
      {t('disputeNote.see')}
    </Link>
  );

  if (poster) {
    return (
      <section
        aria-labelledby="dispute-note"
        className="mb-3 rounded-card border border-warn bg-warn-soft px-3 py-2.5 text-warn-ink"
      >
        <h3 id="dispute-note" className="m-0 text-[0.9375rem] font-bold">
          {t('disputeNote.posterTitle')}
        </h3>
        <p className="m-0 mt-1 text-[0.875rem]">
          {t('disputeNote.posterHeld', { points: points(task.points) })}
        </p>
        <p className="m-0 mt-1 text-[0.875rem] font-semibold">
          {awaiting
            ? overdue
              ? t('disputeNote.posterOverdue', {
                  name: workerName,
                  when: sentAt(block.decision_due_at),
                })
              : t('disputeNote.posterWaiting', {
                  name: workerName,
                  when: sentAt(block.response_due_at),
                  left: hoursMinutes(left),
                })
            : t('disputeNote.bothIn', { name: workerName, when: sentAt(block.decision_due_at) })}
        </p>
        {see}
      </section>
    );
  }

  const theirs = dispute.data?.statements.poster;
  return (
    <>
      <section
        aria-labelledby="dispute-note"
        className={cn(
          'mb-3 rounded-card border px-3 py-2.5',
          awaiting ? 'border-warn bg-warn-soft text-warn-ink' : 'border-line bg-card',
        )}
      >
        <h3 id="dispute-note" className="m-0 text-[0.9375rem] font-bold">
          {t('disputeNote.workerTitle', { name: posterName })}
        </h3>
        <p className="m-0 mt-1 text-[0.875rem]">
          {t('disputeNote.workerHeld', { points: points(task.worker_receives) })}
        </p>
        {awaiting && !overdue && (
          <p
            className={cn(
              'm-0 mt-1 flex flex-wrap justify-between gap-x-3 text-[0.875rem] font-semibold',
              late && 'text-bad-ink',
            )}
          >
            <span>{t('disputeNote.due', { when: sentAt(block.response_due_at) })}</span>
            <span className="tabular-nums">
              {t('countdown.left', { time: hoursMinutes(left) })}
            </span>
          </p>
        )}
        {overdue && (
          <p className="m-0 mt-1 text-[0.875rem] font-semibold">
            {t('disputeNote.overdue', {
              when: sentAt(block.response_due_at),
              decision: sentAt(block.decision_due_at),
            })}
          </p>
        )}
        {!awaiting && (
          <p className="m-0 mt-1 text-[0.875rem] font-semibold">
            {t('disputeNote.sent', { when: sentAt(block.decision_due_at) })}
          </p>
        )}
        {!awaiting && see}
      </section>
      {awaiting && theirs && (
        <section
          aria-label={t('disputeNote.theirSide', { name: posterName })}
          className="mb-3 rounded-card border border-line bg-card px-3 py-2.5"
        >
          <p className="m-0 flex flex-wrap items-center gap-2 text-[0.875rem] font-bold">
            {t('disputeNote.theirSide', { name: posterName })}
            <span className="rounded-full bg-soft px-2 py-0.5 text-[0.75rem]">
              {t(`problem.reason.${dispute.data!.reason}`)}
            </span>
          </p>
          <p className="m-0 mt-1 text-[0.9375rem] break-words whitespace-pre-line">{theirs}</p>
          {see}
        </section>
      )}
      {awaiting && (
        <div data-dock className={dockClass}>
          <Link to={`/disputes/${block.ulid}/respond`} className={primaryButton}>
            {t('disputeNote.give')}
          </Link>
          <p className="m-0 mt-1.5 text-center text-[0.8125rem] text-muted">
            {t('disputeNote.lateOk')}
          </p>
        </div>
      )}
    </>
  );
}

// After the team's decision the task is completed (released or split) or cancelled (refunded).
export function DecidedNote({ task }: { task: PartyTask }) {
  const { t } = useTranslation();
  const block = task.dispute;
  const resolved = block?.status === 'resolved';
  const dispute = useQuery({ ...disputeQuery(block?.ulid ?? ''), enabled: resolved });
  if (!block || !resolved) return null;
  const data = dispute.data;
  const poster = task.my_role === 'poster';
  const other = firstName((poster ? task.worker : task.poster)?.display_name);
  const outcome = data?.outcome;
  const share = data?.worker_share ?? 0;
  return (
    <section
      aria-labelledby="decided-note"
      className="mb-3 rounded-card bg-soft px-3 py-2.5 text-[0.9375rem]"
    >
      <h3 id="decided-note" className="m-0 text-[0.9375rem] font-bold">
        {outcome ? t(`decided.${outcome}Title`) : t('decided.title')}
      </h3>
      {outcome && (
        <p className="m-0 mt-1 text-[0.875rem]">
          {t(`decided.${outcome}.${poster ? 'poster' : 'worker'}`, {
            name: other,
            points: points(task.points),
            receives: points(task.worker_receives),
            share: points(share),
            back: points(task.points - share),
          })}
        </p>
      )}
      <Link to={`/disputes/${block.ulid}`} className={link}>
        {t('decided.see')}
      </Link>
    </section>
  );
}
