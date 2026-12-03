import { Check, Lock, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useMe } from '@/auth/session';
import { cn } from '@/lib/utils';
import { AuthScreen, primaryButton } from '@/screens/auth/AuthScreen';

// Caps are quoted from the spec (§2) until the API exposes them (api-gaps L5).
const tiers = [
  { level: 0, name: 'tier0', can: ['browse'], cannot: ['postOrApply'] },
  { level: 1, name: 'tier1', can: ['apply', 'post1', 'buy'], cannot: ['cashOut'] },
  { level: 2, name: 'tier2', can: ['post2', 'cashOutPoints', 'chip'], cannot: [] },
] as const;

export default function TiersScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const tier = me?.tier ?? 0;

  return (
    <AuthScreen
      copy="tiers"
      back="/me"
      barTitle
      title={t('tiers.title')}
      footer={
        tier === 0 ? (
          <Link to="/profile" className={primaryButton}>
            {t('tiers.finish')}
          </Link>
        ) : tier === 1 ? (
          <Link to="/verify" className={primaryButton}>
            {t('tiers.verify')}
          </Link>
        ) : undefined
      }
    >
      <ol className="m-0 grid list-none gap-2 p-0">
        {tiers.map(({ level, name, can, cannot }) => {
          const here = level === tier;
          return (
            <li
              key={level}
              className={cn(
                'rounded-card bg-card px-3 py-2.5',
                here ? 'border-2 border-pri px-[11px] py-[9px]' : 'border border-line',
              )}
            >
              <h2 className="m-0 flex flex-wrap items-center gap-2 text-[0.9375rem] font-bold">
                <span
                  className={cn(
                    'grid size-6 place-items-center rounded-full text-[0.75rem] font-extrabold',
                    here ? 'bg-pri text-pri-fg' : 'bg-soft',
                  )}
                >
                  {level}
                </span>
                {t(`tiers.${name}`)}
                {here && (
                  <span className="rounded-full bg-pri-soft px-2 text-[0.75rem] font-semibold text-pri-ink">
                    {t('tiers.here')}
                  </span>
                )}
              </h2>
              <ul className="mt-1.5 mb-0 grid list-none gap-0.5 p-0 text-[0.875rem]">
                {can.map((item) => (
                  <li key={item} className="flex items-center gap-1.5 text-ok-ink">
                    <Check size={14} aria-hidden="true" />
                    <span className="sr-only">{t('tiers.can')}</span>
                    <span className="text-fg">{t(`tiers.${item}`)}</span>
                  </li>
                ))}
                {cannot.map((item) => (
                  <li key={item} className="flex items-center gap-1.5 text-muted">
                    <X size={14} aria-hidden="true" />
                    <span className="sr-only">{t('tiers.cannot')}</span>
                    {t(`tiers.${item}`)}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 mb-0 flex items-center gap-1 text-[0.75rem] text-muted">
        <Lock size={12} aria-hidden="true" />
        {t('tiers.others')}
      </p>
      {tier === 2 && <p className="mt-3 mb-0 text-[0.875rem] text-muted">{t('tiers.done')}</p>}
    </AuthScreen>
  );
}
