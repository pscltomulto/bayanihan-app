import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { ScreenTitle } from '@/components/shell/ScreenTitle';

export function ScreenError() {
  const { t } = useTranslation();
  return (
    <>
      <ScreenTitle title={t('shell.error.title')} />
      <OfflineBanner />
      <div className="px-4 pt-2 lg:px-6">
        <p className="m-0 text-muted">{t('shell.error.text')}</p>
        <Link
          to="/"
          className="mt-3 inline-flex min-h-11 items-center font-semibold text-pri underline underline-offset-4"
        >
          {t('shell.error.back')}
        </Link>
      </div>
    </>
  );
}
