import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { isApiError } from '@/api/errors';
import { upload } from '@/api/upload';
import { dockClass } from '@/components/dock';
import { FormAlert } from '@/components/forms/FormAlert';
import { PhotoPicker, type PickedPhoto } from '@/components/forms/PhotoPicker';
import { useDecisionWait } from '@/components/forms/useDecisionWait';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import type { ToastState } from '@/components/shell/Toast';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { refreshTaskViews } from '@/realtime/useTaskChannel';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { field, FieldError } from '@/screens/post/StepWhat';
import { Refused } from '@/screens/task/TaskScreen';
import type { PartyTask } from '@/screens/task/WorkView';
import { taskQuery } from '@/tasks/detail';
import { firstName } from '@/tasks/format';
import { disputeQuery, maxPhotosPerSide, statementMax, statementMin } from '@/trust/disputes';
import type { Dispute } from '@/trust/types';

type Problem = 'lost' | 'blocked' | 'error';

function Form({ dispute, task }: { dispute: Dispute; task: PartyTask }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const decisions = useDecisionWait('work.tooMany');
  const other = firstName(task.poster?.display_name);
  const [statement, setStatement] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [final, setFinal] = useState<'given' | 'resolved' | null>(null);
  const [now] = useState(() => Date.now());
  const left = Math.max(0, maxPhotosPerSide - dispute.evidence.worker.length);
  const overdue = Date.parse(dispute.response_due_at) <= now;

  const sent = () => {
    refreshTaskViews(client, task.ulid);
    void client.invalidateQueries({ queryKey: disputeQuery(dispute.ulid).queryKey });
    const toast: ToastState = { toast: t('respond.sent') };
    void navigate(`/disputes/${dispute.ulid}`, { replace: true, state: toast });
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (progress !== null || !online || decisions.wait > 0) return;
    if (statement.trim().length < statementMin) {
      setErrors({ statement: t('problem.tooShort') });
      return;
    }
    setErrors({});
    setProgress(0);
    // After a lost answer the dispute is read first: if the side arrived, there is nothing to send again.
    if (problem === 'lost') {
      const fresh = await client
        .fetchQuery({ ...disputeQuery(dispute.ulid), staleTime: 0 })
        .catch(() => null);
      if (fresh?.statements.worker) return sent();
    }
    setProblem(null);
    const form = new FormData();
    form.set('statement', statement.trim());
    photos.forEach((photo, index) => form.append('photos[]', photo.blob, `side-${index + 1}.jpg`));
    try {
      await upload(`/disputes/${encodeURIComponent(dispute.ulid)}/statement`, form, {
        onProgress: setProgress,
      });
      sent();
    } catch (error) {
      setProgress(null);
      if (!isApiError(error)) return setProblem('lost');
      if (error.code === 'TOO_MANY_REQUESTS') return decisions.refuse(error);
      if (error.code === 'STATEMENT_ALREADY_GIVEN') return setFinal('given');
      if (error.code === 'DISPUTE_RESOLVED') return setFinal('resolved');
      if (error.code === 'CONTENT_BLOCKED') return setProblem('blocked');
      if (error.status === 422) {
        const fields: Record<string, string> = {};
        for (const [key, value] of Object.entries(error.errors as Record<string, string[]>)) {
          fields[key.startsWith('photos') ? 'photos' : key] = Array.isArray(value)
            ? (value[0] ?? '')
            : String(value);
        }
        return setErrors(fields);
      }
      setProblem(error.kind === 'network' || error.status >= 500 ? 'lost' : 'error');
    }
  };

  if (final) {
    return (
      <StateBlock
        tone="neutral"
        icon={<SearchX size={28} aria-hidden="true" />}
        title={t(`respond.${final}Title`)}
      >
        <p className={stateText}>{t(`respond.${final}`)}</p>
        <Link to={`/disputes/${dispute.ulid}`} replace className={stateButton}>
          {t('respond.seeProblem')}
        </Link>
      </StateBlock>
    );
  }

  const sending = progress !== null;
  return (
    <form
      onSubmit={(event) => void send(event)}
      className="flex flex-1 flex-col px-4 lg:px-6"
      noValidate
    >
      <OfflineBanner lead={t('offline.lead')} className="mx-0" message={t('respond.offline')} />
      <section
        aria-label={t('disputeNote.theirSide', { name: other })}
        className="mb-4 rounded-card border border-line bg-card px-3 py-2.5"
      >
        <p className="m-0 flex flex-wrap items-center gap-2 text-[0.875rem] font-bold">
          {t('disputeNote.theirSide', { name: other })}
          <span className="rounded-full bg-soft px-2 py-0.5 text-[0.75rem]">
            {t(`problem.reason.${dispute.reason}`)}
          </span>
        </p>
        <p className="m-0 mt-1 text-[0.9375rem] break-words whitespace-pre-line">
          {dispute.statements.poster}
        </p>
      </section>

      <label htmlFor="respond-statement" className="block text-[0.9375rem] font-semibold">
        {t('respond.statement')}
      </label>
      <textarea
        id="respond-statement"
        value={statement}
        maxLength={statementMax}
        rows={5}
        disabled={sending}
        aria-invalid={problem === 'blocked' || !!errors.statement || undefined}
        aria-describedby={cn(
          'respond-statement-help',
          problem === 'blocked' && 'respond-statement-blocked',
          errors.statement && 'respond-statement-error',
        )}
        onChange={(event) => {
          setStatement(event.target.value);
          if (problem === 'blocked') setProblem(null);
        }}
        className={cn(field, 'mt-1 h-auto py-2.5')}
      />
      <p
        id="respond-statement-help"
        className="m-0 mt-1 flex justify-between gap-3 text-[0.8125rem] text-muted"
      >
        <span>{t('problem.statementHelp', { name: other })}</span>
        <span className="tabular-nums">
          {t('problem.counter', { n: statement.length.toLocaleString('en-US') })}
        </span>
      </p>
      {errors.statement && <FieldError id="respond-statement-error">{errors.statement}</FieldError>}
      {problem === 'blocked' && (
        <FieldError id="respond-statement-blocked">{t('problem.blocked')}</FieldError>
      )}

      {left > 0 && (
        <div className="mt-4">
          <PhotoPicker
            label={t('respond.photos', { count: left })}
            photos={photos}
            max={left}
            disabled={sending}
            onChange={setPhotos}
          />
          {errors.photos && <FieldError id="respond-photos-error">{errors.photos}</FieldError>}
        </div>
      )}

      <div className={dockClass}>
        {(problem === 'lost' || problem === 'error') && (
          <FormAlert className="mb-3">
            {problem === 'lost' ? t('respond.lost') : t('detail.error')}
          </FormAlert>
        )}
        {decisions.wait > 0 && (
          <p className="m-0 mb-1 text-[0.875rem] text-muted">{t('respond.kept')}</p>
        )}
        {decisions.notice}
        {sending && (
          <div
            role="progressbar"
            aria-label={t('problem.sending', { percent: Math.round(progress * 100) })}
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mb-3 h-2 overflow-hidden rounded-full bg-soft"
          >
            <span
              className="block h-full bg-pri transition-[width]"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        )}
        <button
          type="submit"
          className={primaryButton}
          aria-busy={sending || undefined}
          disabled={!online || decisions.wait > 0 || sending}
        >
          {sending
            ? t('problem.sending', { percent: Math.round(progress * 100) })
            : problem === 'lost'
              ? t('common.tryAgain')
              : t('respond.send')}
        </button>
        <p className="m-0 mt-1.5 text-center text-[0.8125rem] text-muted">
          {overdue
            ? t('respond.lateNote', { when: sentAt(dispute.decision_due_at) })
            : t('respond.due', { when: sentAt(dispute.response_due_at) })}
        </p>
      </div>
    </form>
  );
}

export default function RespondScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const dispute = useQuery(disputeQuery(ulid));
  const taskUlid = dispute.data?.task_ulid ?? '';
  const task = useQuery({ ...taskQuery(taskUlid, null), enabled: !!taskUlid });
  const data = dispute.data;
  const party = task.data && task.data.my_role === 'worker' ? (task.data as PartyTask) : null;
  const open = data && data.status !== 'resolved' && !data.statements.worker;
  const error = dispute.error ?? task.error;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('respond.title')} fallback={`/disputes/${ulid}`} />
      {data && party && open ? (
        <Form dispute={data} task={party} />
      ) : data && task.data ? (
        <StateBlock
          tone="neutral"
          icon={<SearchX size={28} aria-hidden="true" />}
          title={
            data.status === 'resolved'
              ? t('respond.resolvedTitle')
              : data.statements.worker
                ? t('respond.givenTitle')
                : t('respond.notYoursTitle')
          }
        >
          <Link to={`/disputes/${ulid}`} replace className={stateButton}>
            {t('respond.seeProblem')}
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
