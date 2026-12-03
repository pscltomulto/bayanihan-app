import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, IdCard, Lock, Smile } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';
import { ApiError } from '@/api/errors';
import type { Me } from '@/api/types';
import { upload } from '@/api/upload';
import { meQuery } from '@/auth/session';
import { Alert, FormAlert } from '@/components/forms/FormAlert';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown, type Deadline } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { AuthScreen, PrimaryButton, primaryButton, Spinner } from '@/screens/auth/AuthScreen';
import { verificationQuery } from '@/screens/me/verification';
import { canUseCamera } from './device';
import { ID_CONSENT_VERSION, useVerifyFlow } from './flow';

type Problem = 'failed' | 'id' | 'selfie' | 'consent' | 'suspended';

function Row({
  icon,
  title,
  progress,
  status,
  retake,
}: {
  icon: ReactNode;
  title: string;
  progress: number | null;
  status: string | null;
  retake: ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center gap-3 rounded-card border border-line bg-card p-3">
      <span className="grid size-9 flex-none place-items-center rounded-[10px] bg-pri-soft text-pri-ink">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[0.9375rem] font-bold">{title}</p>
        {progress === null ? (
          retake
        ) : (
          <>
            <progress
              value={progress}
              max={1}
              aria-label={title}
              className="mt-1 block h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-pri [&::-moz-progress-bar]:bg-pri"
            />
            <p className="m-0 mt-1 text-[0.8125rem] text-muted">{status}</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function SendScreen() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const { draft } = useVerifyFlow();
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);
  const [done, setDone] = useState(false);

  const send = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const form = new FormData();
      form.append('id_type', draft.idType);
      form.append('id_consent_version', ID_CONSENT_VERSION);
      form.append('id_image', draft.idImage!);
      form.append('selfie', draft.selfie!);
      return upload('/me/verification', form, { onProgress: setProgress });
    },
    onMutate: () => {
      setProblem(null);
      setProgress(0);
    },
    onSuccess: () => {
      client.setQueryData<Me | null>(meQuery.queryKey, (me) =>
        me ? { ...me, verification: { status: 'pending' } } : me,
      );
      void client.invalidateQueries({ queryKey: verificationQuery.queryKey });
      setDone(true);
    },
    onError: async (error) => {
      if (!(error instanceof ApiError)) return setProblem('failed');
      if (error.status === 409 || error.code === 'TIER_TOO_LOW') {
        await Promise.all([
          client.invalidateQueries({ queryKey: meQuery.queryKey }),
          client.invalidateQueries({ queryKey: verificationQuery.queryKey }),
        ]);
        return void navigate(error.status === 409 ? '/verify/status' : '/verify', {
          replace: true,
        });
      }
      if (error.code === 'ACCOUNT_SUSPENDED') return setProblem('suspended');
      if (error.status === 429) return setRefusal(deadlineIn(error.retryAfter ?? 60));
      if (error.status === 422) {
        if ('id_consent_version' in error.errors) return setProblem('consent');
        if ('selfie' in error.errors && !('id_image' in error.errors)) return setProblem('selfie');
        return setProblem('id');
      }
      setProblem('failed');
    },
  });

  if (done) {
    return (
      <AuthScreen
        copy="verify"
        centered
        title={t('verify.doneTitle')}
        footer={
          <Link to="/me" className={primaryButton}>
            {t('verify.backToMe')}
          </Link>
        }
      >
        <span className="order-1 mx-auto grid size-14 place-items-center rounded-full bg-ok-soft text-ok-ink">
          <Check size={28} aria-hidden="true" />
        </span>
        <p className="order-3 mx-auto mt-0 max-w-[300px] text-[0.9375rem] text-muted">
          {t('verify.done')}
        </p>
      </AuthScreen>
    );
  }

  if (!draft.agreed) return <Navigate to="/verify" replace />;
  if (!draft.idImage || !draft.selfie) return <Navigate to="/verify/photos" replace />;

  const sending = send.isPending;
  const idShare = draft.idImage.size / (draft.idImage.size + draft.selfie.size);
  const idProgress = Math.min(1, progress / idShare);
  const selfieProgress = Math.max(0, (progress - idShare) / (1 - idShare));
  const status = (value: number) =>
    value >= 1
      ? t('verify.sent')
      : t('verify.sendingPercent', { percent: Math.round(value * 100) });
  const retake = (what: string, shot: 'id' | 'selfie') => (
    <Link
      to={canUseCamera() ? `/verify/camera/${shot}` : '/verify/photos'}
      aria-label={t('verify.retakeLabel', { what })}
      className="inline-flex min-h-11 items-center text-[0.875rem] font-bold text-pri-ink"
    >
      {t('verify.retake')}
    </Link>
  );
  const blocked = !online || wait > 0 || problem === 'suspended';

  return (
    <AuthScreen
      copy="verify"
      back="/verify/photos"
      barTitle
      title={t('verify.checkTitle')}
      footer={
        <>
          {!sending && (
            <p className="m-0 mb-1 text-center text-[0.8125rem] text-muted lg:mt-3">
              {t('verify.smaller')}
            </p>
          )}
          {/* aria-disabled keeps focus on the button while sending (a11y P04). */}
          <PrimaryButton
            type="button"
            disabled={blocked}
            ariaDisabled={sending}
            onClick={() => {
              if (!sending) send.mutate();
            }}
          >
            {sending ? (
              <>
                <Spinner />
                {t('verify.sending')}
              </>
            ) : problem === 'failed' ? (
              t('common.tryAgain')
            ) : (
              t('verify.send')
            )}
          </PrimaryButton>
        </>
      }
    >
      <OfflineBanner lead={t('offline.lead')} message={t('verify.offline')} className="mx-0" />
      <RetryNotice seconds={wait} deadline={refusal} className="mb-3">
        {(time) => (
          <>
            <strong>{t('verify.tooManyLead')}</strong>{' '}
            <Trans i18nKey="verify.tooManyRetry" components={{ time: <>{time}</> }} />
          </>
        )}
      </RetryNotice>
      {problem === 'failed' && (
        <FormAlert className="mb-3">
          <strong>{t('verify.failedLead')}</strong> {t('verify.failed')}
        </FormAlert>
      )}
      {(problem === 'id' || problem === 'selfie') && (
        <FormAlert className="mb-3">
          <strong>
            {problem === 'id' ? t('verify.idRefusedLead') : t('verify.selfieRefusedLead')}
          </strong>{' '}
          {t('verify.refused')}
        </FormAlert>
      )}
      {problem === 'consent' && (
        <FormAlert className="mb-3">
          {t('verify.consentChanged')}{' '}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center font-bold underline"
          >
            {t('consent.reload')}
          </button>
        </FormAlert>
      )}
      {problem === 'suspended' && (
        <FormAlert icon={Lock} className="mb-3">
          <strong>{t('verify.suspendedLead')}</strong> {t('verify.suspended')}
        </FormAlert>
      )}
      <Row
        icon={<IdCard size={18} aria-hidden="true" />}
        title={
          sending
            ? t('verify.idPhoto')
            : t('verify.idRow', { type: t(`verify.short.${draft.idType}`) })
        }
        progress={sending ? idProgress : null}
        status={status(idProgress)}
        retake={retake(t('verify.idPhoto'), 'id')}
      />
      <Row
        icon={<Smile size={18} aria-hidden="true" />}
        title={t('verify.selfie')}
        progress={sending ? selfieProgress : null}
        status={status(selfieProgress)}
        retake={retake(t('verify.selfie'), 'selfie')}
      />
      {sending && (
        <Alert tone="pri" role="status" className="mt-1">
          {t('verify.keepOpen')}
        </Alert>
      )}
    </AuthScreen>
  );
}
