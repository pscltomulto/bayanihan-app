import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { keptPhone } from '@/auth/keep';
import { Alert } from '@/components/forms/FormAlert';
import { AuthScreen, PrimaryButton } from './AuthScreen';
import { formatPhone } from './phone';

export default function PhoneScreen() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const expired = params.get('expired') === '1';
  const [value, setValue] = useState(() => formatPhone(keptPhone() ?? ''));

  return (
    <AuthScreen
      back="/welcome"
      title={t('phone.title')}
      banner={
        expired && (
          <Alert tone="pri" role="status" className="mb-3">
            <strong>{t('phone.expiredLead')}</strong> {t('phone.expired')}
          </Alert>
        )
      }
      footer={
        <>
          <p className="m-0 mb-1 text-center text-[0.8125rem] leading-[1.4] text-muted lg:mt-3">
            {t('phone.privacy')}
          </p>
          <PrimaryButton>{t('phone.send')}</PrimaryButton>
        </>
      }
    >
      <div className="mb-3">
        <label htmlFor="phone" className="mb-1.5 block text-[0.875rem] font-semibold">
          {t('phone.label')}
        </label>
        <div className="flex min-h-12 items-center rounded-control border border-line-strong bg-card px-3 focus-within:border-2 focus-within:border-pri focus-within:px-[11px]">
          <span
            aria-hidden="true"
            className="mr-2.5 border-r border-line pr-2.5 font-semibold text-muted"
          >
            {t('phone.prefix')}
          </span>
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={value}
            onChange={(event) => setValue(formatPhone(event.target.value))}
            aria-describedby="phone-hint"
            className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none"
          />
        </div>
        <p id="phone-hint" className="mt-1.5 mb-0 text-[0.875rem] text-muted">
          {t('phone.hint')}
        </p>
      </div>
    </AuthScreen>
  );
}
