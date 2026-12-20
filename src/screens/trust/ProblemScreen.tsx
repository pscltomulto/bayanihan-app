import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Clock, SearchX } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { RadioGroup } from 'radix-ui';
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
import { taskQuery } from '@/tasks/detail';
import { firstName, points } from '@/tasks/format';
import type { TaskDetail } from '@/tasks/types';
import { maxPhotosPerSide, statementMax, statementMin } from '@/trust/disputes';
import type { DisputeReason } from '@/trust/types';
import { problemUntil } from './problemWindow';

const responseHours = 24;
const decisionHours = 72;
const mainReasons: DisputeReason[] = ['not_done', 'poor_quality', 'no_show', 'wrong_task'];
const moreReasons: DisputeReason[] = ['unsafe', 'other'];

const without = (errors: Record<string, string>, key: string) =>
  Object.fromEntries(Object.entries(errors).filter(([name]) => name !== key));

type Problem = 'lost' | 'blocked' | 'error';
type Final = 'closed' | 'ended' | 'suspended';

function Form({ task }: { task: TaskDetail }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const decisions = useDecisionWait('work.tooMany');
  const other = firstName('worker' in task ? task.worker?.display_name : null);
  const [reason, setReason] = useState<DisputeReason | null>(null);
  const [more, setMore] = useState(false);
  const [statement, setStatement] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [final, setFinal] = useState<{ kind: Final; at?: string } | null>(null);
  const [now] = useState(() => Date.now());
  const held = points(task.points);

  const opened = () => {
    refreshTaskViews(client, task.ulid);
    const toast: ToastState = { toast: t('problem.sent', { name: other }) };
    void navigate(`/tasks/${task.ulid}`, { replace: true, state: toast });
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (progress !== null || !online || decisions.wait > 0) return;
    const check: Record<string, string> = {};
    if (!reason) check.reason = t('problem.pickReason');
    if (statement.trim().length < statementMin) check.statement = t('problem.tooShort');
    setErrors(check);
    if (Object.keys(check).length > 0) return;
    setProgress(0);
    // After a lost answer the task is read first: if the report went through, there is nothing to send again.
    if (problem === 'lost') {
      const fresh = await client
        .fetchQuery({ ...taskQuery(task.ulid, null), staleTime: 0 })
        .catch(() => null);
      if (fresh?.status === 'disputed') return opened();
    }
    setProblem(null);
    const form = new FormData();
    form.set('reason', reason!);
    form.set('statement', statement.trim());
    photos.forEach((photo, index) =>
      form.append('photos[]', photo.blob, `problem-${index + 1}.jpg`),
    );
    try {
      await upload(`/tasks/${encodeURIComponent(task.ulid)}/dispute`, form, {
        onProgress: setProgress,
      });
      opened();
    } catch (error) {
      setProgress(null);
      if (!isApiError(error)) return setProblem('lost');
      if (error.code === 'TOO_MANY_REQUESTS') return decisions.refuse(error);
      if (error.code === 'DISPUTE_WINDOW_CLOSED') {
        const at = (error.errors as { auto_release_at?: string }).auto_release_at;
        return setFinal({ kind: 'closed', at: at ?? task.auto_release_at ?? undefined });
      }
      if (error.code === 'INVALID_TRANSITION') return setFinal({ kind: 'ended' });
      if (error.code === 'ACCOUNT_SUSPENDED') return setFinal({ kind: 'suspended' });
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
        tone={final.kind === 'suspended' ? 'bad' : 'neutral'}
        icon={
          final.kind === 'suspended' ? (
            <Ban size={28} aria-hidden="true" />
          ) : (
            <Clock size={28} aria-hidden="true" />
          )
        }
        title={t(`problem.${final.kind}Title`)}
      >
        <p className={stateText}>
          {t(`problem.${final.kind}`, { name: other, when: final.at ? sentAt(final.at) : '' })}
        </p>
        <Link to={`/tasks/${task.ulid}`} replace className={stateButton}>
          {t('problem.backToTask')}
        </Link>
      </StateBlock>
    );
  }

  const reasons = more ? [...mainReasons, ...moreReasons] : mainReasons;
  const sending = progress !== null;
  return (
    <form
      onSubmit={(event) => void send(event)}
      className="flex flex-1 flex-col px-4 lg:px-6"
      noValidate
    >
      <OfflineBanner lead={t('offline.lead')} className="mx-0" message={t('problem.offline')} />
      <p className="m-0 mb-3 text-[0.875rem] text-muted wrap-anywhere">
        {task.title} · {'worker' in task ? task.worker?.display_name : ''}
      </p>
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1.5 p-0 text-[0.9375rem] font-semibold">{t('problem.why')}</legend>
        <RadioGroup.Root
          value={reason ?? ''}
          onValueChange={(value) => {
            setReason(value as DisputeReason);
            setErrors((current) => without(current, 'reason'));
          }}
          disabled={sending}
          aria-label={t('problem.why')}
          aria-describedby={errors.reason ? 'problem-reason-error' : undefined}
          className="grid gap-2"
        >
          {reasons.map((value) => (
            <RadioGroup.Item
              key={value}
              value={value}
              className={cn(
                'min-h-12 rounded-control border px-3 py-2 text-left',
                reason === value ? 'border-pri bg-pri-soft' : 'border-line-strong bg-card',
              )}
            >
              <span className="block font-semibold">{t(`problem.reason.${value}`)}</span>
              {t(`problem.reasonNote.${value}`, { defaultValue: '' }) && (
                <span
                  className={cn(
                    'block text-[0.8125rem]',
                    reason === value ? 'text-pri-ink' : 'text-muted',
                  )}
                >
                  {t(`problem.reasonNote.${value}`)}
                </span>
              )}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        {!more && (
          <button
            type="button"
            onClick={() => setMore(true)}
            className="mt-1 inline-flex min-h-11 items-center font-semibold text-pri-ink underline"
          >
            {t('problem.more')}
          </button>
        )}
        {errors.reason && <FieldError id="problem-reason-error">{errors.reason}</FieldError>}
      </fieldset>

      <label htmlFor="problem-statement" className="mt-4 block text-[0.9375rem] font-semibold">
        {t('problem.statement')}
      </label>
      <textarea
        id="problem-statement"
        value={statement}
        maxLength={statementMax}
        rows={5}
        disabled={sending}
        aria-invalid={problem === 'blocked' || !!errors.statement || undefined}
        aria-describedby={cn(
          'problem-statement-help',
          problem === 'blocked' && 'problem-statement-blocked',
          errors.statement && 'problem-statement-error',
        )}
        onChange={(event) => {
          setStatement(event.target.value);
          if (problem === 'blocked') setProblem(null);
          setErrors((current) => without(current, 'statement'));
        }}
        className={cn(field, 'mt-1 h-auto py-2.5')}
      />
      <p
        id="problem-statement-help"
        className="m-0 mt-1 flex justify-between gap-3 text-[0.8125rem] text-muted"
      >
        <span>{t('problem.statementHelp', { name: other })}</span>
        <span className="tabular-nums">
          {t('problem.counter', { n: statement.length.toLocaleString('en-US') })}
        </span>
      </p>
      {errors.statement && <FieldError id="problem-statement-error">{errors.statement}</FieldError>}
      {problem === 'blocked' && (
        <FieldError id="problem-statement-blocked">{t('problem.blocked')}</FieldError>
      )}

      <div className="mt-4">
        <PhotoPicker
          label={t('problem.photos')}
          photos={photos}
          max={maxPhotosPerSide}
          disabled={sending}
          onChange={(next) => {
            setPhotos(next);
            setErrors((current) => without(current, 'photos'));
          }}
        />
        {errors.photos && <FieldError id="problem-photos-error">{errors.photos}</FieldError>}
      </div>

      <section
        aria-labelledby="problem-next"
        className="mt-4 rounded-card border border-line bg-card px-3 py-2.5"
      >
        <h2 id="problem-next" className="m-0 text-[0.9375rem] font-bold">
          {t('problem.nextTitle')}
        </h2>
        <ul className="m-0 mt-1 list-disc ps-5 text-[0.875rem]">
          <li>{t('problem.nextHeld', { points: held })}</li>
          <li>
            {t('problem.nextAnswer', {
              name: other,
              when: sentAt(new Date(now + responseHours * 3_600_000).toISOString()),
            })}
          </li>
          <li>
            {t('problem.nextDecide', {
              when: sentAt(new Date(now + decisionHours * 3_600_000).toISOString()),
            })}
          </li>
        </ul>
      </section>

      <div className={dockClass}>
        {(problem === 'lost' || problem === 'error') && (
          <FormAlert className="mb-3">
            {problem === 'lost' ? t('problem.lost') : t('detail.error')}
          </FormAlert>
        )}
        {decisions.wait > 0 && (
          <p className="m-0 mb-1 text-[0.875rem] text-muted">{t('problem.nothingYet')}</p>
        )}
        {decisions.notice}
        {sending && (
          <div className="mb-3">
            <div
              role="progressbar"
              aria-label={t('problem.sending', { percent: Math.round(progress * 100) })}
              aria-valuenow={Math.round(progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 overflow-hidden rounded-full bg-soft"
            >
              <span
                className="block h-full bg-pri transition-[width]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <p className="m-0 mt-1 text-[0.8125rem] text-muted">{t('problem.safe')}</p>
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
              : t('problem.send', { points: held })}
        </button>
        <p className="m-0 mt-1.5 text-center text-[0.8125rem] text-muted">
          {t('problem.sendNote', { name: other })}
        </p>
      </div>
    </form>
  );
}

export default function ProblemScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const task = useQuery(taskQuery(ulid, null));
  const data = task.data;
  const [now] = useState(() => Date.now());
  const allowed = data ? problemUntil(data, now) !== false : false;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('problem.title')} fallback={`/tasks/${ulid}`} />
      {data && allowed ? (
        <Form task={data} />
      ) : data?.status === 'disputed' && data.my_role === 'poster' ? (
        <StateBlock
          tone="neutral"
          icon={<Clock size={28} aria-hidden="true" />}
          title={t('problem.alreadyTitle')}
        >
          <p className={stateText}>{t('problem.already')}</p>
          <Link to={`/tasks/${ulid}`} replace className={stateButton}>
            {t('problem.backToTask')}
          </Link>
        </StateBlock>
      ) : data ? (
        <StateBlock
          tone="neutral"
          icon={<SearchX size={28} aria-hidden="true" />}
          title={
            data.my_role === 'poster' && data.status === 'proof_submitted'
              ? t('problem.closedTitle')
              : t('problem.endedTitle')
          }
        >
          <p className={stateText}>
            <Trans
              i18nKey={
                data.my_role === 'poster' && data.status === 'proof_submitted'
                  ? 'problem.closed'
                  : 'problem.ended'
              }
              values={{
                name: firstName('worker' in data ? data.worker?.display_name : null),
                when: data.auto_release_at ? sentAt(data.auto_release_at) : '',
              }}
            />
          </p>
          <Link to={`/tasks/${ulid}`} replace className={stateButton}>
            {t('problem.backToTask')}
          </Link>
        </StateBlock>
      ) : task.isError ? (
        <Refused error={task.error} onRetry={() => void task.refetch()} />
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('application.loading')}
        </p>
      )}
    </div>
  );
}
