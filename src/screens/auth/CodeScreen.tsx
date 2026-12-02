import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router';
import type { CodeSent } from '@/auth/otp';
import { AuthScreen } from './AuthScreen';
import { formatPhone } from './phone';

export default function CodeScreen() {
  const { t } = useTranslation();
  const sent = useLocation().state as CodeSent | null;
  if (!sent?.phone) return <Navigate to="/sign-in" replace />;
  const shown = `0${formatPhone(sent.phone)}`;

  return (
    <AuthScreen back="/sign-in" title={t('code.title')}>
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
    </AuthScreen>
  );
}
