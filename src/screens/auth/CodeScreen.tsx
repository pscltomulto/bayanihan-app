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
import { formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { cn } from '@/lib/utils';
import { AuthScreen, PrimaryButton, Spinner } from './AuthScreen';
import { formatPhone } from './phone';

type Problem =
  | { kind: 'wrong'; left: number | null }
  | { kind: 'expired' }
  | { kind: 'locked' }
  | { kind: 'failed'; reason: 'server' | 'network' };

function secondsLeft(sent: CodeSent) {
  return Math.max(0, Math.ceil(sent.resendIn - (Date.now() - sent.sentAt) / 1000));
}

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
  const [resendRefusal, setResendRefusal] = useState<{ seconds: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const submitted = useRef<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  const resendStart = useMemo(() => secondsLeft(sent), [sent]);
  const resendWait = useCountdown(resendStart);
  const refusedWait = useCountdown(resendRefusal?.seconds ?? null);

  const verify = useMutation({
    mutationFn: (entered: string) => verifyCode(sent.phone, entered),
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
      setProblem({ kind: 'failed', reason: error.kind === 'network' ? 'network' : 'server' });
    },
  });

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
      submitted.current = null;
      setNotice(t('code.sentNew'));
      field.current?.focus();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 429) {
        setResendRefusal({ seconds: error.retryAfter ?? 60 });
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
    verify.mutate(digits);
  }

  if (closed) {
    return (
      <AuthScreen back="/sign-in" title={t('code.closedTitle')} centered>
        <span className="order-1 mx-auto mb-1 grid size-16 place-items-center rounded-full bg-soft text-fg">
          <UserX size={28} aria-hidden="true" />
        </span>
        <p className="order-3 mx-auto mt-0 mb-2 max-w-[300px] text-[0.9375rem] text-muted">
          {t('code.closed')}
        </p>
      </AuthScreen>
    );
  }

  const fieldError =
    problem?.kind === 'wrong'
      ? problem.left === null
        ? t('code.wrongNoCount')
        : t('code.wrong', { count: problem.left })
      : problem?.kind === 'expired'
        ? t('code.expired')
        : null;
  const needsNewCode =
    problem?.kind === 'expired' ||
    problem?.kind === 'locked' ||
    (problem?.kind === 'wrong' && problem.left === 0);
  const shown = `0${formatPhone(sent.phone)}`;

  return (
    <AuthScreen
      back="/sign-in"
      title={t('code.title')}
      banner={
        <OfflineBanner lead={t('offline.lead')} message={t('code.offline')} className="mx-0" />
      }
      footer={
        needsNewCode && (
          <PrimaryButton
            type="button"
            disabled={resend.isPending || refusedWait > 0}
            onClick={() => resend.mutate()}
          >
            {resend.isPending && <Spinner />}
            {t('code.sendNew')}
          </PrimaryButton>
        )
      }
    >
      <p className="m-0 mb-4 text-[0.9375rem] text-muted">
        {t('code.sentTo', { phone: shown })}{' '}
        <Link
          to="/sign-in"
          state={{ phone: sent.phone }}
          aria-label={t('code.changeLabel')}
          className="font-bold text-pri-ink"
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
        readOnly={verify.isPending}
        onChange={(event) => enter(event.target.value)}
        aria-invalid={fieldError ? true : undefined}
        aria-describedby="code-status"
        className={cn(
          'block h-14 w-full rounded-control border bg-card pl-[0.4em] text-center text-[1.75rem] font-bold tracking-[0.4em] text-fg tabular-nums outline-none placeholder:font-normal placeholder:text-muted',
          fieldError ? 'border-2 border-bad' : 'border-line-strong focus:border-2 focus:border-pri',
        )}
      />
      <div id="code-status" aria-live="polite">
        {verify.isPending || verify.isPaused ? (
          <p className="mt-1.5 mb-0 flex items-center gap-2 text-[0.875rem] text-muted">
            {!verify.isPaused && <Spinner />}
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
      <RetryNotice seconds={refusedWait} startedWith={resendRefusal?.seconds ?? 0} className="mt-3">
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
