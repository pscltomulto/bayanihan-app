import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export default function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <div className="px-4 pt-2 lg:px-6">
      <p className="m-0 text-muted">{t('shell.notFound')}</p>
      <Link
        to="/"
        className="mt-3 inline-flex min-h-11 items-center font-semibold text-pri underline underline-offset-4"
      >
        {t('shell.error.back')}
      </Link>
    </div>
  );
}
