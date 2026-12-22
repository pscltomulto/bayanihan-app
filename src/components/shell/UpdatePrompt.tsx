import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function UpdatePrompt({ onReload }: { onReload: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="pointer-events-auto flex min-h-12 items-center gap-2.5 rounded-card bg-fg py-1.5 pr-1.5 pl-3.5 text-[0.9375rem] font-medium text-bg shadow-[0_8px_24px_rgb(0_0_0/0.2)]">
      <RefreshCw size={18} aria-hidden="true" className="flex-none" />
      <span className="flex-1">{t('shell.update.ready')}</span>
      <button
        type="button"
        onClick={onReload}
        className="relative inline-flex min-h-9 flex-none items-center rounded-control border border-bg/40 px-3 text-[0.875rem] font-bold text-bg before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
      >
        {t('shell.update.reload')}
      </button>
    </div>
  );
}
