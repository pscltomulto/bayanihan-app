import { useTranslation } from 'react-i18next';
import { primaryButton } from '@/screens/auth/AuthScreen';
import type { Draft } from '@/post/draft';
import { rules } from '@/post/rules';

const field =
  'mt-1 w-full rounded-control border border-line-strong bg-card px-3 py-2.5 text-base text-fg outline-none placeholder:text-muted focus:border-2 focus:border-pri focus:px-[11px] focus:py-[9px]';

export function StepWhat({
  draft,
  onChange,
  onNext,
}: {
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onNext();
      }}
    >
      <h2 className="m-0 text-section">{t('post.what.heading')}</h2>
      <label className="mt-4 block text-[0.875rem] font-semibold" htmlFor="post-title">
        {t('post.what.title')}
      </label>
      <input
        id="post-title"
        value={draft.title}
        maxLength={rules.titleMax}
        placeholder={t('post.what.titleHint')}
        onChange={(event) => onChange({ title: event.target.value })}
        className={field}
      />
      <button type="submit" className={primaryButton}>
        {t('post.what.next')}
      </button>
    </form>
  );
}
