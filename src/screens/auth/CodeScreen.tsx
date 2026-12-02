import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Lock, UserX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router';
import { ApiError } from '@/api/errors';
import { requestCode, type CodeSent } from '@/auth/otp';
import { completeSignIn, verifyCode } from '@/auth/signIn';
import { FormAlert } from '@/components/forms/FormAlert';
import { RetryNotice } from '@/components/forms/RetryNotice';
import {
  deadlineIn,
  formatCountdown,
  useCountdown,
  type Deadline,
} from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { AuthScreen, PrimaryButton, Spinner } from './AuthScreen';
import { formatPhone } from './phone';

type Problem =
  | { kind: 'wrong'; left: number | null }
  | { kind: 'expired' }
  | { kind: 'locked' }
  | { kind: 'failed'; reason: 'server' | 'network' };

export default function CodeScreen() {
  const initial = useLocation().state as CodeSent | null;
  if (!initial?.phone) return <Navigate to="/sign-in" replace />;
  return <EnterCode initial={initial} />;
}

function EnterCode({ initial }: { initial: CodeSent }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [sent, setSent] = useState(initial);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [closed, setClosed] = useState(false);
  const [resendRefusal, setResendRefusal] = useState<Deadline | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [verifyRefusal, setVerifyRefusal] = useState<Deadline | null>(null);
  const submitted = useRef<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const online = useOnlineStatus();

  const resendDeadline = useMemo(() => deadlineIn(sent.resendIn, sent.sentAt), [sent]);
  const resendWait = useCountdown(resendDeadline);
  const refusedWait = useCountdown(resendRefusal);
  const verifyWait = useCountdown(verifyRefusal);
  const lifeDeadline = useMemo(() => deadlineIn(sent.expiresIn, sent.sentAt), [sent]);
  const timedOut = useCountdown(lifeDeadline) === 0;

  const verify = useMutation({
    mutationFn: (entered: string) => verifyCode(sent.phone, entered),
    // Offline codes are held here instead, so one that runs out while waiting is never sent.
    networkMode: 'always',
    onSuccess: (signedIn) => completeSignIn(client, sent.phone, signedIn),
    onError: (error) => {
      if (!(error instanceof ApiError)) return setProblem({ kind: 'failed', reason: 'server' });
      if (error.code === 'ACCOUNT_CLOSED') return setClosed(true);
      if (error.code === 'OTP_LOCKED') {
        setCode('');
        return setProblem({ kind: 'locked' });
      }
      if (error.code === 'OTP_EXPIRED') return setProblem({ kind: 'expired' });
      if (error.code === 'OTP_INVALID') {
        const left = error.errors.attempts_left;
        return setProblem({ kind: 'wrong', left: typeof left === 'number' ? left : null });
      }
      submitted.current = null;
      if (error.status === 429) return setVerifyRefusal(deadlineIn(error.retryAfter ?? 60));
      setProblem({ kind: 'failed', reason: error.kind === 'network' ? 'network' : 'server' });
    },
  });

  const latest = useRef({ held, sent });
  useEffect(() => {
    latest.current = { held, sent };
  });
  const { mutate } = verify;
  useEffect(() => {
    const resume = () => {
      const { held: waiting, sent: current } = latest.current;
      if (!waiting) return;
      setHeld(null);
      if (Date.now() >= current.sentAt + current.expiresIn * 1000) return;
      mutate(waiting);
    };
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [mutate]);

  useEffect(() => {
    if (problem?.kind === 'wrong' || problem?.kind === 'expired') field.current?.focus();
  }, [problem]);

  const resend = useMutation({
    mutationFn: () => requestCode(sent.phone),
    networkMode: 'always',
    onSuccess: (next) => {
      setSent(next);
      setCode('');
      setProblem(null);
      setResendRefusal(null);
      setVerifyRefusal(null);
      setHeld(null);
      submitted.current = null;
      setNotice(t('code.sentNew'));
      field.current?.focus();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 429) {
        setResendRefusal(deadlineIn(error.retryAfter ?? 60));
      } else {
        setProblem({
          kind: 'failed',
          reason: error instanceof ApiError && error.kind === 'network' ? 'network' : 'server',
        });
      }
    },
  });

  function enter(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    setNotice(null);
    if (digits.length < 6) {
      submitted.current = null;
      if (problem?.kind === 'wrong' || problem?.kind === 'failed') setProblem(null);
      return;
    }
    if (submitted.current === digits || verify.isPending) return;
    submitted.current = digits;
    setProblem(null);
    if (online) verify.mutate(digits);
    else setHeld(digits);
  }

  if (closed) {
    return (
      <AuthScreen copy="code" back="/sign-in" title={t('code.closedTitle')} centered>
        <span className="order-1 mx-auto mb-1 grid size-16 place-items-center rounded-full bg-soft text-fg">
          <UserX size={28} aria-hidden="true" />
        </span>
        <p className="order-3 mx-auto mt-0 mb-2 max-w-[300px] text-[0.9375rem] text-muted">
          {t('code.closed')}
        </p>
      </AuthScreen>
    );
  }

  const expired =
    problem?.kind === 'expired' || (timedOut && !verify.isPending && !verify.isSuccess);
  const fieldError =
    problem?.kind === 'wrong'
      ? problem.left === null
        ? t('code.wrongNoCount')
        : t('code.wrong', { count: problem.left })
      : expired
        ? t('code.expired')
        : null;
  const needsNewCode =
    expired || problem?.kind === 'locked' || (problem?.kind === 'wrong' && problem.left === 0);
  const shown = `0${formatPhone(sent.phone)}`;

  return (
    <AuthScreen
      copy="code"
      back="/sign-in"
      title={t('code.title')}
      banner={
        <OfflineBanner lead={t('offline.lead')} message={t('code.offline')} className="mx-0" />
      }
      footer={
        needsNewCode ? (
          <PrimaryButton
            type="button"
            disabled={resend.isPending || refusedWait > 0}
            onClick={() => resend.mutate()}
          >
            {resend.isPending && <Spinner />}
            {t('code.sendNew')}
          </PrimaryButton>
        ) : (
          problem?.kind === 'failed' && (
            <PrimaryButton
              type="button"
              disabled={!online || verify.isPending}
              onClick={() => {
                setProblem(null);
                submitted.current = code;
                verify.mutate(code);
              }}
            >
              {t('common.tryAgain')}
            </PrimaryButton>
          )
        )
      }
    >
      <p className="m-0 mb-4 text-[0.9375rem] text-muted">
        {t('code.sentTo', { phone: shown })}{' '}
        <Link
          to="/sign-in"
          state={{ phone: sent.phone }}
          aria-label={t('code.changeLabel')}
          className="inline-flex min-h-11 items-center align-middle font-bold text-pri-ink"
        >
          {t('code.change')}
        </Link>
      </p>
      <label htmlFor="code" className="sr-only">
        {t('code.label')}
      </label>
      <input
        id="code"
        ref={field}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={12}
        placeholder={t('code.placeholder')}
        value={code}
        readOnly={verify.isPending || held !== null || needsNewCode || verifyWait > 0}
        onChange={(event) => enter(event.target.value)}
        aria-invalid={fieldError ? true : undefined}
        aria-describedby="code-status"
        className={cn(
          'block h-14 w-full rounded-control border bg-card pl-[0.4em] text-center text-[1.75rem] font-bold tracking-[0.4em] text-fg tabular-nums outline-none placeholder:font-normal placeholder:text-muted',
          fieldError ? 'border-2 border-bad' : 'border-line-strong focus:border-2 focus:border-pri',
        )}
      />
      <div id="code-status" aria-live="polite">
        {verify.isPending || (held !== null && !expired) ? (
          <p className="mt-1.5 mb-0 flex items-center gap-2 text-[0.875rem] text-muted">
            {verify.isPending && <Spinner />}
            {t('code.checking')}
          </p>
        ) : fieldError ? (
          <p className="mt-1.5 mb-0 flex items-start gap-1.5 text-[0.875rem] font-medium text-bad-ink">
            <CircleAlert size={16} aria-hidden="true" className="mt-0.5 flex-none" />
            {fieldError}
          </p>
        ) : notice ? (
          <p className="mt-1.5 mb-0 text-[0.875rem] text-muted">{notice}</p>
        ) : null}
      </div>
      {problem?.kind === 'locked' && (
        <FormAlert icon={Lock} className="mt-3">
          {t('code.locked')}
        </FormAlert>
      )}
      {problem?.kind === 'failed' && (
        <FormAlert className="mt-3">{t(`errors.${problem.reason}`)}</FormAlert>
      )}
      <RetryNotice seconds={verifyWait} deadline={verifyRefusal} className="mt-3">
        {(time) => (
          <>
            <strong>{t('code.tooManyLead')}</strong>{' '}
            <Trans i18nKey="code.tooManyRetry" components={{ time: <>{time}</> }} />
          </>
        )}
      </RetryNotice>
      <RetryNotice seconds={refusedWait} deadline={resendRefusal} className="mt-3">
        {(time) => (
          <>
            <strong>{t('phone.tooManyLead')}</strong>{' '}
            <Trans i18nKey="code.resendTooManyRetry" components={{ time: <>{time}</> }} />
          </>
        )}
      </RetryNotice>
      {!needsNewCode && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[0.875rem]">
          <span className="text-muted">{t('code.didntGet')}</span>
          {resendWait > 0 ? (
            <span className="inline-flex min-h-6 items-center rounded-full bg-soft px-2 text-[0.75rem] font-semibold whitespace-nowrap">
              <Trans
                i18nKey="code.resendIn"
                components={{
                  time: <span className="ml-1 tabular-nums">{formatCountdown(resendWait)}</span>,
                }}
              />
            </span>
          ) : (
            <button
              type="button"
              disabled={resend.isPending || refusedWait > 0}
              onClick={() => resend.mutate()}
              className="inline-flex min-h-11 items-center text-[0.9375rem] font-bold text-pri-ink disabled:opacity-50"
            >
              {t('code.resend')}
            </button>
          )}
        </div>
      )}
    </AuthScreen>
  );
}
