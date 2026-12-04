import { Hammer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';

// Applying is built in the next phase; until then "I can do this" lands here (deviation D8).
export default function ApplyScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
      <SubBar title={t('bar.applyTitle')} fallback={`/tasks/${ulid}`} />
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
