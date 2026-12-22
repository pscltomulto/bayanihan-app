import { en } from '../../src/i18n/en';
import { fil } from '../../src/i18n/fil';

// The visible text of a key in either language, so one spec can walk the app in both.
// Plural keys pick their form the way i18next does; <tags> from Trans are dropped.
export function dictionary(language: 'en' | 'fil') {
  const root = language === 'fil' ? fil : en;
  const plural = new Intl.PluralRules(language);
  const lookup = (key: string) =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], root);

  return (key: string, values: Record<string, string | number> = {}) => {
    const count = values.count;
    const found =
      typeof count === 'number'
        ? (lookup(`${key}_${count === 0 ? 'zero' : plural.select(count)}`) ??
          lookup(`${key}_${plural.select(count)}`) ??
          lookup(key))
        : lookup(key);
    if (typeof found !== 'string') throw new Error(`No ${language} text for ${key}`);
    return found
      .replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ''))
      .replace(/<[^>]+>/g, '');
  };
}
