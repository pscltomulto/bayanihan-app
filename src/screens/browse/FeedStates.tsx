import { CircleAlert, SearchX, Sun, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import type { Filters } from '@/tasks/feed';

export function QuietDay({
  filters,
  place,
  onChange,
}: {
  filters: Filters;
  place: string | null;
  onChange: (next: Filters) => void;
}) {
  const { t } = useTranslation();
  const post = (
    <Link to="/post" className={filters.area === 'all' ? stateButton : stateOutline}>
      {t('browse.postTask')}
    </Link>
  );
  if (filters.area === 'near') {
    return (
      <StateBlock
        tone="pri"
        icon={<Sun size={28} aria-hidden="true" />}
        title={t('browse.quietTitleNear')}
      >
        <p className={stateText}>{t('browse.quietNear', { km: filters.radius })}</p>
        {filters.radius < 10 && (
          <button
            type="button"
            className={stateButton}
            onClick={() => onChange({ ...filters, radius: 10 })}
          >
            {t('browse.quietWiden')}
          </button>
        )}
        {post}
      </StateBlock>
    );
  }
  if (filters.area === 'barangay' && place) {
    return (
      <StateBlock
        tone="pri"
        icon={<Sun size={28} aria-hidden="true" />}
        title={t('browse.quietTitleIn', { place })}
      >
        <p className={stateText}>{t('browse.quietIn', { place })}</p>
        <button
          type="button"
          className={stateButton}
          onClick={() => onChange({ ...filters, area: 'all', barangay: null })}
        >
          {t('browse.quietAll')}
        </button>
        {post}
      </StateBlock>
    );
  }
  return (
    <StateBlock
      tone="pri"
      icon={<Sun size={28} aria-hidden="true" />}
      title={t('browse.quietTitle')}
    >
      <p className={stateText}>{t('browse.quiet')}</p>
      {post}
    </StateBlock>
  );
}

export function NothingMatches({ summary, onClear }: { summary: string; onClear: () => void }) {
  const { t } = useTranslation();
  return (
    <StateBlock
      tone="neutral"
      icon={<SearchX size={28} aria-hidden="true" />}
      title={t('browse.noMatchTitle')}
    >
      <p className={stateText}>{t('browse.noMatch', { summary })}</p>
      <button type="button" className={stateButton} onClick={onClear}>
        {t('browse.clearFilters')}
      </button>
    </StateBlock>
  );
}

export function FeedError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <StateBlock
      tone="bad"
      icon={<CircleAlert size={28} aria-hidden="true" />}
      title={t('browse.errorTitle')}
    >
      <p className={stateText}>{t('browse.error')}</p>
      <button type="button" className={stateButton} onClick={onRetry}>
        {t('common.tryAgain')}
      </button>
    </StateBlock>
  );
}

export function FeedOffline() {
  const { t } = useTranslation();
  return (
    <StateBlock
      tone="neutral"
      icon={<WifiOff size={28} aria-hidden="true" />}
      title={t('browse.offlineTitle')}
    >
      <p className={stateText}>{t('browse.offlineCold')}</p>
    </StateBlock>
  );
}
