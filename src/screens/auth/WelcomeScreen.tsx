import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { takeSignedOutNote } from '@/auth/signedOutNote';
import { BrandMark } from '@/components/shell/BrandMark';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { fallbackLang } from '@/i18n';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { AuthScreen, PrimaryButton } from './AuthScreen';
import { LanguageToggle } from './LanguageToggle';

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const navigate = useNavigate();
  const [note] = useState(takeSignedOutNote);

  return (
    <AuthScreen
      welcome
      title={t('welcome.title')}
      top={
        <div className="flex justify-end px-3 pt-[calc(0.25rem+env(safe-area-inset-top))] lg:hidden">
          <LanguageToggle />
        </div>
      }
      banner={
        <>
          <div role="status">
            {note && (
              <p className="mt-0 mb-4 flex items-start gap-2.5 rounded-card bg-ok-soft px-3 py-2.5 text-[0.875rem] leading-[1.4] text-ok-ink">
                <CircleCheck size={18} aria-hidden="true" className="mt-px flex-none" />
                <span>
                  <strong className="block">
                    {t(note === 'everywhere' ? 'signOut.everywhereTitle' : 'signOut.doneTitle')}
                  </strong>
                  {t(note === 'everywhere' ? 'signOut.everywhereText' : 'signOut.doneText')}
                </span>
              </p>
            )}
          </div>
          <OfflineBanner
            lead={<span lang={fallbackLang('offline.lead')}>{t('offline.lead')}</span>}
            message={<span lang={fallbackLang('welcome.offline')}>{t('welcome.offline')}</span>}
            className="mx-0 mb-4"
          />
          <BrandMark
            aria-hidden="true"
            width="72"
            height="72"
            className="mb-4 rounded-[15px] lg:hidden"
          />
        </>
      }
      footer={
        <PrimaryButton type="button" disabled={!online} onClick={() => void navigate('/sign-in')}>
          {t('welcome.continue')}
        </PrimaryButton>
      }
    >
      <p className="m-0 mb-4 text-[0.9375rem] text-muted lg:hidden">{t('welcome.subtitle')}</p>
    </AuthScreen>
  );
}
