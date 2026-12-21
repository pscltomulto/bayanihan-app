import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { unreadCountQuery } from '@/notifications/queries';

export function AppBar() {
  const { t } = useTranslation();
  // Offline the last count stays: it lives in memory for this visit only.
  const count = useQuery(unreadCountQuery).data ?? 0;
  return (
    <header className="absolute top-0 right-0 z-10 pt-[calc(0.5rem+env(safe-area-inset-top))] pr-[calc(0.5rem+env(safe-area-inset-right))] lg:pt-[calc(0.75rem+env(safe-area-inset-top))] lg:pr-[calc(1.5rem+env(safe-area-inset-right))]">
      <Link
        to="/notifications"
        aria-label={t('notices.bell', { count })}
        className="relative grid size-11 place-items-center rounded-full text-fg"
      >
        <Bell size={24} aria-hidden="true" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[0.6875rem] leading-none font-bold text-bad-fg ring-2 ring-bg"
          >
            {count > 9 ? '9+' : count}
          </span>
        )}
      </Link>
    </header>
  );
}
