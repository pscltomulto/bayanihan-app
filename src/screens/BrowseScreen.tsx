import { useState } from 'react';
import { UserRound, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useMe } from '@/auth/session';
import { Placeholder } from './Placeholder';

// Hidden for this visit only (decision 0003 #1): the card comes back on the next visit until tier 1.
let hiddenThisVisit = false;

export function showSetupCardAgain() {
  hiddenThisVisit = false;
}

function SetupCard({ missing }: { missing: number }) {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(hiddenThisVisit);
  if (hidden) return null;
  return (
    <section
      aria-labelledby="setup-card-title"
      className="mx-4 mb-3 flex items-center gap-2.5 rounded-card bg-pri-soft py-2.5 pr-1.5 pl-3 text-pri-ink lg:mx-6"
    >
      <span className="grid size-8 flex-none place-items-center rounded-[8px] bg-card text-fg">
        <UserRound size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="setup-card-title" className="m-0 text-[0.875rem] font-bold text-fg">
          {t('setupCard.title')}
        </h2>
        <p className="m-0 text-[0.75rem] text-fg">
          {t('setupCard.progress', { done: 5 - missing })}
        </p>
      </div>
      <Link
        to="/profile"
        className="relative inline-flex min-h-9 flex-none items-center rounded-control bg-pri px-3 text-[0.8125rem] font-bold text-pri-fg before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
      >
        {t('setupCard.continue')}
      </Link>
      <button
        type="button"
        aria-label={t('setupCard.hide')}
        onClick={() => {
          hiddenThisVisit = true;
          setHidden(true);
        }}
        className="grid size-11 flex-none place-items-center rounded-full text-fg"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </section>
  );
}

export default function BrowseScreen() {
  const me = useMe();
  return (
    <>
      {me && me.tier === 0 && <SetupCard missing={me.missing.length} />}
      <Placeholder />
    </>
  );
}
