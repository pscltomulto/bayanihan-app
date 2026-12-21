import { useTranslation } from 'react-i18next';
import { isKnown } from '@/notifications/kinds';
import type { Notice } from '@/notifications/types';

// Q6: the API writes English. In English the API's title is the heading; in Filipino the heading is the
// app's own for the kind, and the API's line under it is marked English for screen readers.
export function useNoticeText() {
  const { t, i18n } = useTranslation();
  const filipino = i18n.language === 'fil';
  return (notice: Notice) => {
    const kindHeading = isKnown(notice.kind) ? t(`notice.kind.${notice.kind}`) : null;
    const heading = filipino ? (kindHeading ?? notice.title) : (notice.title ?? kindHeading);
    return {
      heading: heading ?? '',
      headingLang: filipino && !kindHeading ? ('en' as const) : undefined,
      bodyLang: filipino ? ('en' as const) : undefined,
    };
  };
}
