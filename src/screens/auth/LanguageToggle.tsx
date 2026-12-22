import { useQueryClient } from '@tanstack/react-query';
import { ToggleGroup } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import type { Language } from '@/api/types';
import { useMe } from '@/auth/session';
import { chooseOnThisPhone, chooseSignedIn, currentLanguage } from '@/i18n';

const choices: Language[] = ['en', 'fil'];

export function LanguageToggle() {
  const { t, i18n } = useTranslation();
  const value = i18n.language === 'fil' ? 'fil' : currentLanguage();
  const me = useMe();
  const client = useQueryClient();

  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        // Tapping the language already shown unsets the group; it still means "this one".
        const chosen = next === '' ? value : next;
        if (chosen !== 'en' && chosen !== 'fil') return;
        const choose = me ? chooseSignedIn(chosen, me, client) : chooseOnThisPhone(chosen);
        // A dictionary that cannot load leaves the page in the language it has.
        void choose.catch(() => undefined);
      }}
      aria-label={t('language.label')}
      className="inline-flex overflow-hidden rounded-full border border-line-strong bg-card"
    >
      {choices.map((language) => (
        <ToggleGroup.Item
          key={language}
          value={language}
          lang={language}
          className="grid min-h-11 place-items-center px-3.5 text-[0.875rem] font-semibold text-muted data-[state=on]:bg-pri-soft data-[state=on]:text-pri-ink"
        >
          {t(`language.${language}`)}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
