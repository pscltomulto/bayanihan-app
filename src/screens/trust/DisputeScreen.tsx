import { useRef, useState, type ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, ImagePlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { upload } from '@/api/upload';
import { Avatar } from '@/components/Avatar';
import { FormAlert } from '@/components/forms/FormAlert';
import { useDecisionWait } from '@/components/forms/useDecisionWait';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { useMe } from '@/auth/session';
import { prepareImage } from '@/lib/image/compress';
import { clock, sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { Refused } from '@/screens/task/TaskScreen';
import type { PartyTask } from '@/screens/task/WorkView';
import { taskQuery } from '@/tasks/detail';
import { firstName, points } from '@/tasks/format';
import { disputeQuery, maxPhotosPerSide } from '@/trust/disputes';
import type { Dispute, Evidence } from '@/trust/types';

type Side = 'poster' | 'worker';
const card = 'rounded-card border border-line bg-card px-3 py-2.5';

function Steps({ dispute }: { dispute: Dispute }) {
  const { t } = useTranslation();
  const at = dispute.status === 'awaiting_response' ? 1 : dispute.status === 'open' ? 2 : 3;
  const labels = [
    t('dispute.step.reported'),
    t('dispute.step.both'),
    at === 3 ? t('dispute.step.decided') : t('dispute.step.decision'),
  ];
  return (
    <ol aria-label={t('dispute.steps')} className="m-0 mb-3 grid list-none grid-cols-3 gap-1 p-0">
      {labels.map((label, index) => {
        const done = index < at;
        const now = index === at;
        return (
          <li
            key={label}
            aria-current={now ? 'step' : undefined}
            className="grid justify-items-center gap-1 text-center"
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid size-7 place-items-center rounded-full border-2 text-[0.8125rem] font-bold',
                done && 'border-pri bg-pri text-on-pri',
                now && 'border-pri bg-card text-pri-ink',
                !done && !now && 'border-line-strong bg-card text-muted',
              )}
            >
              {done ? <Check size={14} /> : index + 1}
            </span>
            <span
              className={cn('text-[0.75rem] leading-4', now ? 'font-bold text-fg' : 'text-muted')}
            >
              {label}
              <span className="sr-only"> ({done ? t('work.done') : now ? t('work.now') : ''})</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Photos({
  side,
  photos,
  onExpired,
}: {
  side: string;
  photos: Evidence[];
  onExpired: () => void;
}) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState<Set<string>>(new Set());
  if (photos.length === 0) return null;
  return (
    <>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
        {photos.map((photo, index) => (
          <li key={photo.ulid} className="size-20 overflow-hidden rounded-control bg-soft">
            {broken.has(photo.url) ? (
              <span className="grid size-full place-items-center text-muted">
                <CircleAlert size={20} aria-label={t('dispute.photoBroken')} />
              </span>
            ) : (
              <a
                href={photo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block size-full"
              >
                <img
                  src={photo.url}
                  alt={t('dispute.photo', { side, n: index + 1, count: photos.length })}
                  className="size-full object-cover"
                  onError={() => {
                    setBroken((current) => new Set(current).add(photo.url));
                    onExpired();
                  }}
                />
              </a>
            )}
          </li>
        ))}
      </ul>
      {broken.size > 0 && (
        <button
          type="button"
          onClick={() => {
            setBroken(new Set());
            onExpired();
          }}
          className="mt-1 min-h-11 text-left text-[0.8125rem] font-semibold text-pri-ink underline"
        >
          {t('dispute.expired')}
        </button>
      )}
    </>
  );
}

function SideCard({
  dispute,
  side,
  me,
  name,
  photoName,
  onExpired,
}: {
  dispute: Dispute;
  side: Side;
  me: Side;
  name: string;
  photoName: string;
  onExpired: () => void;
}) {
  const { t } = useTranslation();
  const statement = dispute.statements[side];
  const label = side === me ? t('dispute.you', { name }) : t(`dispute.${side}`, { name });
  return (
    <section aria-label={label} className={card}>
      <p className="m-0 flex flex-wrap items-center gap-2 text-[0.875rem]">
        <Avatar name={name} photo={null} size={28} />
        <b>{label}</b>
        {side === dispute.opened_by && (
          <>
            <span className="text-muted">{sentAt(dispute.created_at)}</span>
            <span className="rounded-full bg-soft px-2 py-0.5 text-[0.75rem] font-bold">
              {t(`problem.reason.${dispute.reason}`)}
            </span>
          </>
        )}
      </p>
      {statement ? (
        <p className="m-0 mt-1 text-[0.9375rem] break-words whitespace-pre-line">{statement}</p>
      ) : (
        <p className="m-0 mt-1 text-[0.875rem] text-muted">
          {dispute.status === 'resolved'
            ? t('dispute.noSide', { name })
            : t('dispute.waiting', { name, when: sentAt(dispute.response_due_at) })}
        </p>
      )}
      <Photos side={photoName} photos={dispute.evidence[side]} onExpired={onExpired} />
    </section>
  );
}

function Decision({ dispute, task, me }: { dispute: Dispute; task: PartyTask; me: Side }) {
  const { t } = useTranslation();
  const posterName = firstName(task.poster?.display_name);
  const workerName = firstName(task.worker?.display_name);
  const outcome = dispute.outcome!;
  const share = dispute.worker_share ?? 0;
  const row = 'flex justify-between gap-3 py-1.5';
  const worker = me === 'worker';
  return (
    <section aria-labelledby="decision" className={cn(card, 'border-pri')}>
      <h2 id="decision" className="m-0 text-[1.0625rem] font-bold">
        {outcome === 'refund_poster'
          ? worker
            ? t('dispute.refundTitle', { name: posterName })
            : t('dispute.refundTitleYou')
          : outcome === 'release_worker'
            ? worker
              ? t('dispute.releaseTitleYou')
              : t('dispute.releaseTitle', { name: workerName })
            : t('dispute.splitTitle')}
      </h2>
      <dl className="m-0 mt-2 divide-y divide-line text-[0.9375rem]">
        <div className={row}>
          <dt>{t('dispute.held')}</dt>
          <dd className="m-0 tabular-nums">{points(task.points)} pts</dd>
        </div>
        {outcome === 'release_worker' && (
          <>
            <div className={row}>
              <dt>{t('confirm.fee')}</dt>
              <dd className="m-0 tabular-nums">{points(task.fee)} pts</dd>
            </div>
            <div className={row}>
              <dt className="font-bold">
                {worker ? t('dispute.youReceive') : t('dispute.receives', { name: workerName })}
              </dt>
              <dd className="m-0 font-bold tabular-nums">
                {points(task.worker_receives)} pts · ₱{points(task.worker_receives)}
              </dd>
            </div>
          </>
        )}
        {outcome === 'refund_poster' && (
          <>
            <div className={row}>
              <dt>{t('dispute.fee')}</dt>
              <dd className="m-0 tabular-nums">0 pts</dd>
            </div>
            <div className={row}>
              <dt className="font-bold">
                {worker ? t('dispute.backTo', { name: posterName }) : t('dispute.backToYou')}
              </dt>
              <dd className="m-0 font-bold tabular-nums">
                {points(task.points)} pts · ₱{points(task.points)}
              </dd>
            </div>
          </>
        )}
        {outcome === 'split' && (
          <>
            <div className={row}>
              <dt>{worker ? t('dispute.backTo', { name: posterName }) : t('dispute.backToYou')}</dt>
              <dd className="m-0 tabular-nums">{points(task.points - share)} pts</dd>
            </div>
            <div className={row}>
              <dt className="font-bold">
                {worker ? t('dispute.yourShare') : t('dispute.share', { name: workerName })}
              </dt>
              <dd className="m-0 font-bold tabular-nums">{points(share)} pts</dd>
            </div>
          </>
        )}
      </dl>
      {outcome === 'split' && (
        <p className="m-0 mt-1 text-[0.8125rem] text-muted">
          {worker ? t('dispute.splitFeeYou') : t('dispute.splitFee', { name: workerName })}{' '}
          {worker && (
            <Link to="/wallet/history" className="font-bold text-pri-ink">
              {t('dispute.seeWallet')}
            </Link>
          )}
        </p>
      )}
      {dispute.admin_note && (
        <div className="mt-3 rounded-control bg-soft px-3 py-2">
          <p className="m-0 text-[0.8125rem] font-bold">
            {dispute.resolved_at
              ? t('dispute.teamAt', { when: sentAt(dispute.resolved_at) })
              : t('dispute.team')}
          </p>
          <p className="m-0 mt-0.5 text-[0.9375rem] break-words whitespace-pre-line">
            {dispute.admin_note}
          </p>
        </div>
      )}
      {outcome === 'refund_poster' ? (
        <p className="m-0 mt-2 text-[0.875rem] text-muted">{t('dispute.noRatings')}</p>
      ) : (
        <Link
          to={`/tasks/${task.ulid}`}
          className="mt-2 inline-flex min-h-11 items-center font-bold text-pri-ink"
        >
          {t('rating.rate', { name: worker ? posterName : workerName })}
        </Link>
      )}
    </section>
  );
}

function AddPhotos({ dispute, mine }: { dispute: Dispute; mine: Side }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const decisions = useDecisionWait('work.tooMany');
  const [progress, setProgress] = useState<{ count: number; done: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dropped, setDropped] = useState(0);
  const left = Math.max(0, maxPhotosPerSide - dispute.evidence[mine].length);

  const add = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    const files = picked.slice(0, left);
    event.target.value = '';
    if (files.length === 0) return;
    setProblem(null);
    setDropped(picked.length - files.length);
    setProgress({ count: files.length, done: 0 });
    const form = new FormData();
    try {
      for (const [index, file] of files.entries()) {
        form.append('photos[]', await prepareImage(file, 'task'), `evidence-${index + 1}.jpg`);
      }
    } catch {
      setProgress(null);
      return setProblem(t('dispute.photoRefused'));
    }
    try {
      const answer = await upload<{ data: Dispute }>(
        `/disputes/${encodeURIComponent(dispute.ulid)}/evidence`,
        form,
        { onProgress: (done) => setProgress({ count: files.length, done }) },
      );
      client.setQueryData(disputeQuery(dispute.ulid).queryKey, answer.data);
    } catch (error) {
      if (!isApiError(error)) setProblem(t('dispute.addLost'));
      else if (error.code === 'TOO_MANY_REQUESTS') decisions.refuse(error);
      else if (error.code === 'ACCOUNT_SUSPENDED') setProblem(t('dispute.suspended'));
      else if (error.code === 'DISPUTE_RESOLVED') setProblem(t('dispute.resolvedNow'));
      else if (error.status === 422) {
        const photos = (error.errors as { photos?: string[] }).photos;
        setProblem(photos?.[0] ?? error.message);
      } else setProblem(error.kind === 'network' ? t('dispute.addLost') : t('detail.error'));
      void client.invalidateQueries({ queryKey: disputeQuery(dispute.ulid).queryKey });
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="mt-1">
      {problem && <FormAlert className="mb-2">{problem}</FormAlert>}
      {dropped > 0 && (
        <p className="m-0 mb-2 text-[0.875rem] text-muted">
          {t('dispute.dropped', { count: dropped })}
        </p>
      )}
      {decisions.notice}
      {progress ? (
        <p role="status" className="m-0 py-2 text-[0.875rem] font-semibold">
          {t('dispute.adding', {
            count: progress.count,
            percent: Math.round(progress.done * 100),
          })}
        </p>
      ) : left > 0 ? (
        <label
          className={cn(
            'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-card px-3.5 font-bold text-fg',
            (!online || decisions.wait > 0) && 'pointer-events-none opacity-50',
          )}
        >
          <ImagePlus size={18} aria-hidden="true" />
          {t('dispute.add', { count: left })}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={!online || decisions.wait > 0}
            onChange={(event) => void add(event)}
            className="sr-only"
          />
        </label>
      ) : (
        <p className="m-0 text-[0.875rem] text-muted">{t('dispute.atLimit')}</p>
      )}
    </div>
  );
}

function Body({ dispute, task }: { dispute: Dispute; task: PartyTask }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const me = useMe();
  const side: Side = task.my_role === 'poster' ? 'poster' : 'worker';
  const posterName = firstName(task.poster?.display_name);
  const workerName = firstName(task.worker?.display_name);
  const suspended = me?.status === 'suspended';
  const resolved = dispute.status === 'resolved';
  const reloadedAt = useRef(0);
  const expired = () => {
    if (Date.now() - reloadedAt.current < 60_000) return;
    reloadedAt.current = Date.now();
    void client.invalidateQueries({ queryKey: disputeQuery(dispute.ulid).queryKey });
  };
  const sides: Side[] = ['poster', 'worker'];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 pb-6 lg:px-6">
      <Steps dispute={dispute} />
      {suspended && (
        <p
          role="status"
          className="m-0 rounded-card bg-bad-soft px-3 py-2.5 text-[0.875rem] text-bad-ink"
        >
          {t('dispute.suspended')}
        </p>
      )}
      {resolved ? (
        <>
          <Decision dispute={dispute} task={task} me={side} />
          <p className="m-0 text-[0.875rem] text-muted">{t('dispute.readOnly')}</p>
        </>
      ) : (
        <p className="m-0 flex flex-wrap justify-between gap-x-3 text-[0.9375rem] font-semibold">
          <span>{t('dispute.decidesBy', { when: sentAt(dispute.decision_due_at) })}</span>
          <span className="tabular-nums">
            {t('dispute.heldPts', {
              points: points(side === 'poster' ? task.points : task.worker_receives),
            })}
          </span>
        </p>
      )}
      {sides.map((one) => (
        <div key={one}>
          <SideCard
            dispute={dispute}
            side={one}
            me={side}
            name={one === 'poster' ? posterName : workerName}
            photoName={one === 'poster' ? posterName : workerName}
            onExpired={expired}
          />
          {one === side && !resolved && !suspended && <AddPhotos dispute={dispute} mine={side} />}
          {one === side &&
            side === 'worker' &&
            !resolved &&
            !suspended &&
            !dispute.statements.worker && (
              <Link to={`/disputes/${dispute.ulid}/respond`} className={cn(primaryButton, 'mt-2')}>
                {t('disputeNote.give')}
              </Link>
            )}
        </div>
      ))}
    </div>
  );
}

export default function DisputeScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const dispute = useQuery(disputeQuery(ulid));
  const taskUlid = dispute.data?.task_ulid ?? '';
  const task = useQuery({ ...taskQuery(taskUlid, null), enabled: !!taskUlid });
  const data = dispute.data;
  const party = task.data && task.data.my_role ? (task.data as PartyTask) : null;
  const error = dispute.error ?? task.error;

  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
      <SubBar
        title={data?.status === 'resolved' ? t('dispute.titleDone') : t('dispute.title')}
        fallback={taskUlid ? `/tasks/${taskUlid}` : '/my-tasks'}
      />
      {data && (
        <OfflineBanner
          lead={t('offline.lead')}
          message={t('dispute.offline', { time: clock(dispute.dataUpdatedAt) })}
        />
      )}
      {data && party ? (
        <>
          <p className="m-0 mb-3 px-4 text-[0.875rem] text-muted wrap-anywhere lg:px-6">
            <Link to={`/tasks/${party.ulid}`} className="font-semibold text-fg">
              {party.title}
            </Link>
          </p>
          <Body dispute={data} task={party} />
        </>
      ) : isApiError(error, 'NOT_FOUND') ? (
        <StateBlock
          tone="neutral"
          icon={<CircleAlert size={28} aria-hidden="true" />}
          title={t('dispute.goneTitle')}
        >
          <p className={stateText}>{t('dispute.gone')}</p>
          <Link to="/my-tasks" className={stateButton}>
            {t('detail.myTasks')}
          </Link>
        </StateBlock>
      ) : error ? (
        <Refused
          error={error}
          onRetry={() => void (dispute.error ? dispute.refetch() : task.refetch())}
        />
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('dispute.loading')}
        </p>
      )}
    </div>
  );
}
