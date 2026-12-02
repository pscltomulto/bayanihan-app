import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod/mini';
import { ApiError } from '@/api/errors';
import { keptPhone } from '@/auth/keep';
import { requestCode } from '@/auth/otp';
import { applyApiErrors } from '@/components/forms/applyApiErrors';
import { Alert, FormAlert } from '@/components/forms/FormAlert';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown, type Deadline } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { AuthScreen, PrimaryButton, Spinner } from './AuthScreen';
import { formatPhone, phoneDigits } from './phone';

type Values = { phone: string };

export default function PhoneScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const [params] = useSearchParams();
  const expired = params.get('expired') === '1';
  const back = (useLocation().state as { phone?: string } | null)?.phone;

  const schema = z.object({
    phone: z
      .string()
      .check(z.refine((value) => phoneDigits(value).length === 10, t('phone.invalid'))),
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { phone: formatPhone(back ?? keptPhone() ?? '') },
  });
  const fieldError = form.formState.errors.phone?.message;

  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);
  const [failure, setFailure] = useState<'server' | 'network' | null>(null);
  const [leftover, setLeftover] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: requestCode,
    networkMode: 'always',
    onSuccess: (sent) => void navigate('/sign-in/code', { state: sent }),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 429) {
        setRefusal(deadlineIn(error.retryAfter ?? 60));
      } else if (error instanceof ApiError && error.status === 422) {
        setLeftover(applyApiErrors(form, error, ['phone']));
      } else {
        setFailure(error instanceof ApiError && error.kind === 'network' ? 'network' : 'server');
      }
    },
  });

  const blocked = !online || send.isPending || wait > 0;
  const { onChange, ...field } = form.register('phone');

  return (
    <AuthScreen
      copy="phone"
      back="/welcome"
      title={t('phone.title')}
      onSubmit={(event) =>
        void form.handleSubmit((values) => {
          if (blocked) return;
          setFailure(null);
          setLeftover(null);
          send.mutate(phoneDigits(values.phone));
        })(event)
      }
      banner={
        <>
          <OfflineBanner lead={t('offline.lead')} message={t('phone.offline')} className="mx-0" />
          {expired && (
            <Alert tone="pri" role="status" className="mb-3">
              <strong>{t('phone.expiredLead')}</strong> {t('phone.expired')}
            </Alert>
          )}
        </>
      }
      footer={
        <>
          <p className="m-0 mb-1 text-center text-[0.8125rem] leading-[1.4] text-muted lg:mt-3">
            {t('phone.privacy')}
          </p>
          <PrimaryButton disabled={blocked}>
            {send.isPending ? (
              <>
                <Spinner />
                {t('phone.sending')}
              </>
            ) : failure ? (
              t('common.tryAgain')
            ) : (
              t('phone.send')
            )}
          </PrimaryButton>
        </>
      }
    >
      <div className="mb-3">
        <label htmlFor="phone" className="mb-1.5 block text-[0.875rem] font-semibold">
          {t('phone.label')}
        </label>
        <div
          className={cn(
            'flex min-h-12 items-center rounded-control border bg-card px-3 focus-within:border-2 focus-within:px-[11px]',
            fieldError
              ? 'border-2 border-bad px-[11px]'
              : 'border-line-strong focus-within:border-pri',
          )}
        >
          <span
            aria-hidden="true"
            className="mr-2.5 border-r border-line pr-2.5 font-semibold text-muted"
          >
            {t('phone.prefix')}
          </span>
          <input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'phone-error' : 'phone-hint'}
            {...field}
            onChange={(event) => {
              event.target.value = formatPhone(event.target.value);
              void onChange(event);
            }}
            className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none"
          />
        </div>
        {fieldError ? (
          <p
            id="phone-error"
            className="mt-1.5 mb-0 flex items-start gap-1.5 text-[0.875rem] font-medium text-bad-ink"
          >
            <CircleAlert size={16} aria-hidden="true" className="mt-0.5 flex-none" />
            {fieldError}
          </p>
        ) : (
          <p id="phone-hint" className="mt-1.5 mb-0 text-[0.875rem] text-muted">
            {t('phone.hint')}
          </p>
        )}
      </div>
      <RetryNotice seconds={wait} deadline={refusal}>
        {(time) => (
          <>
            <strong>{t('phone.tooManyLead')}</strong>{' '}
            <Trans i18nKey="phone.tooManyRetry" components={{ time: <>{time}</> }} />
          </>
        )}
      </RetryNotice>
      {leftover && <FormAlert>{leftover}</FormAlert>}
      {failure && (
        <FormAlert>
          <strong>{t('phone.failedLead')}</strong> {t(`errors.${failure}`)}
        </FormAlert>
      )}
    </AuthScreen>
  );
}
