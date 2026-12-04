import { ChevronLeft, Hammer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';

// Applying is built in the next phase; until then "I can do this" lands here (deviation D8).
export default function ApplyScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
      <div className="flex min-h-14 items-center gap-1 pt-[calc(0.5rem+env(safe-area-inset-top))] pr-2 pb-1 pl-2 lg:pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <Link
          to={`/tasks/${ulid}`}
          aria-label={t('common.back')}
          className="grid size-11 flex-none place-items-center rounded-full text-fg"
        >
          <ChevronLeft size={24} aria-hidden="true" />
        </Link>
        <h1 tabIndex={-1} className="m-0 text-[1.25rem] leading-tight font-bold focus:outline-none">
          {t('bar.applyTitle')}
        </h1>
      </div>
      <StateBlock
        icon={<Hammer size={28} aria-hidden="true" />}
        tone="pri"
        title={t('bar.soonTitle')}
      >
        <p className={stateText}>{t('bar.soon')}</p>
        <Link to={`/tasks/${ulid}`} className={stateButton}>
          {t('bar.backToTask')}
        </Link>
      </StateBlock>
    </div>
  );
}
