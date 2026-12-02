import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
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
