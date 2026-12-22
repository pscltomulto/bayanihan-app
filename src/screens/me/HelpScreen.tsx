import { ChevronDown, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { SubBar } from '@/components/shell/SubBar';
import { OfflineBanner } from '@/components/shell/OfflineBanner';

const topics = ['how', 'safety', 'points', 'report'] as const;

const listClass =
  'm-0 list-none divide-y divide-line overflow-hidden rounded-card border border-line bg-card p-0';

export default function HelpScreen() {
  const { t } = useTranslation();
  // D6: the address comes from the build settings; a build without one says so instead of guessing.
  const contact = import.meta.env.VITE_SUPPORT_CONTACT?.trim();
  return (
    <div className="mx-auto w-full max-w-[600px] lg:max-w-[720px] lg:px-2">
      <SubBar title={t('help.title')} fallback="/me" />
      <OfflineBanner />
      <section aria-labelledby="help-help" className="mx-4 mb-4 lg:mx-6">
        <h2 id="help-help" className="m-0 mb-1.5 text-[0.8125rem] font-bold text-muted">
          {t('help.help')}
        </h2>
        <ul className={listClass}>
          {topics.map((topic) => (
            <li key={topic}>
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 font-medium [&::-webkit-details-marker]:hidden">
                  <span className="flex-1">{t(`help.${topic}`)}</span>
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className="flex-none text-muted transition-transform group-open:rotate-180"
                  />
                </summary>
                <p className="m-0 px-3 pb-3 text-[0.9375rem] leading-normal text-muted">
                  {t(`help.${topic}Text`)}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="help-contact" className="mx-4 mb-4 lg:mx-6">
        <h2 id="help-contact" className="m-0 mb-1.5 text-[0.8125rem] font-bold text-muted">
          {t('help.contactTitle')}
        </h2>
        <p className="m-0 rounded-card border border-line bg-card px-3 py-3 text-[0.9375rem]">
          {contact ? t('help.contact', { contact }) : t('help.contactMissing')}
        </p>
      </section>
      <section aria-labelledby="help-legal" className="mx-4 mb-6 lg:mx-6">
        <h2 id="help-legal" className="m-0 mb-1.5 text-[0.8125rem] font-bold text-muted">
          {t('help.legal')}
        </h2>
        <ul className={listClass}>
          {(['terms', 'privacy'] as const).map((page) => (
            <li key={page}>
              <Link
                to={`/${page}`}
                className="flex min-h-14 items-center gap-3 px-3 font-medium text-fg"
              >
                <span className="flex-1">{t(`help.${page}`)}</span>
                <ExternalLink size={18} aria-hidden="true" className="flex-none text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
