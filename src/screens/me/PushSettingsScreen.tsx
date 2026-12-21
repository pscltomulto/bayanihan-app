import { Bell, List } from 'lucide-react';
import { Switch } from 'radix-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { SubBar } from '@/components/shell/SubBar';

const card = 'rounded-card border border-line bg-card';
const groupTitle = 'm-0 mb-1.5 px-1 text-[0.8125rem] font-bold text-muted';

// Decision 4 A: web push has no subscription endpoint yet (gap 2), so this page asks the browser for
// nothing and sends no device; it says so and points at the bell.
export default function PushSettingsScreen() {
  const { t } = useTranslation();
  const pushId = useId();
  const listId = useId();
  return (
    <div className="mx-auto w-full max-w-[600px] lg:max-w-[720px] lg:px-2">
      <SubBar title={t('meHub.notifications')} fallback="/me" />
      <div className="grid gap-5 px-4 pb-6 lg:px-6">
        <section aria-labelledby={pushId}>
          <h2 id={pushId} className={groupTitle}>
            {t('pushSettings.push')}
          </h2>
          <div className={`${card} p-3`}>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-9 flex-none place-items-center rounded-full bg-soft text-muted">
                <Bell size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="m-0 font-bold">{t('pushSettings.soonTitle')}</p>
                <p className="m-0 mt-1 text-[0.875rem] text-muted">{t('pushSettings.soon')}</p>
              </div>
              <Switch.Root
                disabled
                checked={false}
                aria-label={t('pushSettings.push')}
                className="relative mt-1 h-7 w-12 flex-none rounded-full bg-line-strong opacity-60"
              >
                <Switch.Thumb className="block size-6 translate-x-0.5 rounded-full bg-card shadow" />
              </Switch.Root>
            </div>
            <p className="m-0 mt-2 inline-block rounded-full bg-soft px-2 py-0.5 text-[0.75rem] font-bold text-muted">
              {t('pushSettings.badge')}
            </p>
          </div>
        </section>
        <section aria-labelledby={listId}>
          <h2 id={listId} className={groupTitle}>
            {t('pushSettings.inApp')}
          </h2>
          <Link to="/notifications" className={`${card} flex items-start gap-3 p-3 text-fg`}>
            <span className="mt-0.5 grid size-9 flex-none place-items-center rounded-full bg-pri-soft text-pri-ink">
              <List size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold">{t('pushSettings.list')}</span>
              <span className="block text-[0.875rem] text-muted">{t('pushSettings.listText')}</span>
            </span>
          </Link>
        </section>
      </div>
    </div>
  );
}
