import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { useSession } from '@/auth/session';
import { AuthScreen } from './AuthScreen';

// The documents are still with the lawyer (spec §9); the links from Before you start land here until then.
export default function LegalScreen() {
  const { t } = useTranslation();
  const privacy = useLocation().pathname === '/privacy';
  const session = useSession();
  const back =
    session.kind !== 'signed-in' ? '/welcome' : session.me?.consent.required ? '/start' : '/me';
  return (
    <AuthScreen
      copy="legal"
      back={back}
      backInHistory
      title={privacy ? t('legal.privacy') : t('legal.terms')}
    >
      <p className="m-0 text-[0.9375rem] text-muted">{t('legal.pending')}</p>
    </AuthScreen>
  );
}
