import { Check, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { MissingField } from '@/api/types';
import { useMe } from '@/auth/session';
import { cn } from '@/lib/utils';
import { AuthScreen, primaryButton, secondaryButton } from './AuthScreen';

const fields: MissingField[] = ['display_name', 'photo', 'barangay', 'bio'];

export default function FirstRunScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const missing = me?.missing ?? fields;
  const items = [
    { key: 'phone', done: true },
    ...fields.map((field) => ({ key: field, done: !missing.includes(field) })),
  ];

  return (
    <AuthScreen
      copy="firstRun"
      title={t('firstRun.title')}
      top={
        <span className="mx-4 mt-[calc(4rem+env(safe-area-inset-top))] grid size-10 place-items-center rounded-full bg-ok-soft text-ok-ink lg:mx-0 lg:mt-0">
          <Check size={22} aria-hidden="true" />
        </span>
      }
      footer={
        <div className="flex flex-col lg:mt-2">
          <Link to="/profile" className={primaryButton}>
            {t('firstRun.setUp')}
          </Link>
          <Link to="/" className={secondaryButton}>
            {t('firstRun.lookAround')}
          </Link>
        </div>
      }
    >
      <p className="m-0 mb-4 text-[0.9375rem] text-muted">{t('firstRun.intro')}</p>
      <ul aria-label={t('firstRun.list')} className="m-0 grid list-none gap-2 p-0 text-[0.875rem]">
        {items.map(({ key, done }) => (
          <li
            key={key}
            className={cn('flex items-center gap-2', done ? 'font-medium text-ok-ink' : 'text-fg')}
          >
            {done ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {t(`firstRun.${key}`)}
            <span className="sr-only">{done ? t('firstRun.done') : t('firstRun.todo')}</span>
          </li>
        ))}
      </ul>
    </AuthScreen>
  );
}
