import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

// The bar of a screen opened from another: Back, the title, and the screen's own actions.
export function SubBar({
  title,
  fallback = '/',
  actions,
}: {
  title: string;
  fallback?: string;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const opened = useLocation().key !== 'default';
  return (
    <div className="flex min-h-14 items-center gap-1 pt-[calc(0.5rem+env(safe-area-inset-top))] pr-2 pb-1 pl-2 lg:pt-[calc(0.75rem+env(safe-area-inset-top))]">
      <Link
        to={fallback}
        aria-label={t('common.back')}
        onClick={(event) => {
          // Back keeps the list, its filters and its scroll when this screen was opened from it.
          if (opened) {
            event.preventDefault();
            void navigate(-1);
          }
        }}
        className="grid size-11 flex-none place-items-center rounded-full text-fg"
      >
        <ChevronLeft size={24} aria-hidden="true" />
      </Link>
      <h1
        tabIndex={-1}
        className="m-0 min-w-0 flex-1 text-[1.25rem] leading-tight font-bold wrap-break-word focus:outline-none"
      >
        {title}
      </h1>
      {actions}
    </div>
  );
}
