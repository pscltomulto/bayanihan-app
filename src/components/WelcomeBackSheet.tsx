import { CircleAlert, IdCard } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useMe } from '@/auth/session';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { stateButton, stateGhost } from './StateBlock';

const reasons = ['reverify_required', 'dormant_review'] as const;
type Reason = (typeof reasons)[number];

function seenKey(ulid: string, reason: Reason) {
  return `bayanihan.sheet.${ulid}.${reason}`;
}

function seen(ulid: string, reason: Reason) {
  try {
    return localStorage.getItem(seenKey(ulid, reason)) === '1';
  } catch {
    return false;
  }
}

function forgetSeen(ulid: string, reason: Reason) {
  try {
    localStorage.removeItem(seenKey(ulid, reason));
  } catch {
    // Nothing was kept to forget.
  }
}

function markSeen(ulid: string, reason: Reason) {
  try {
    localStorage.setItem(seenKey(ulid, reason), '1');
  } catch {
    // Without storage the sheet may show again on the next visit, which is harmless.
  }
}

// Decision 0003 #11: once per reason, on return. A tier-1 account stamped for re-verification has no ID to re-check.
export function WelcomeBackSheet() {
  const { t } = useTranslation();
  const me = useMe();
  const [closed, setClosed] = useState<string | null>(null);

  const active: Record<Reason, boolean> = {
    dormant_review: me?.post_blocked_reason === 'dormant_review',
    reverify_required: me?.tier === 2 && me.reverify_required,
  };
  const reason: Reason | null = active.dormant_review
    ? 'dormant_review'
    : active.reverify_required
      ? 'reverify_required'
      : null;
  // Decided once per account and reason, so marking it seen on opening doesn't close it again.
  const key = me && reason ? `${me.ulid}.${reason}` : null;
  const [first, setFirst] = useState<{ key: string | null; seen: boolean }>({
    key: null,
    seen: true,
  });
  if (key !== first.key) setFirst({ key, seen: me && reason ? seen(me.ulid, reason) : true });
  const open = key !== null && key === first.key && !first.seen && closed !== key;

  // A reason that has ended is forgotten, so the sheet shows again if it ever starts again.
  // post_blocked_reason names only the first failing rule; a higher one may hide a review still going on.
  const blocked = me?.post_blocked_reason;
  const ended = [
    !active.dormant_review && (blocked === null || blocked === 'reverify_required')
      ? 'dormant_review'
      : '',
    !active.reverify_required ? 'reverify_required' : '',
  ].join();
  const ulid = me?.ulid;
  useEffect(() => {
    if (!ulid) return;
    for (const each of reasons) if (ended.includes(each)) forgetSeen(ulid, each);
  }, [ulid, ended]);

  if (!me || !reason || !key) return null;

  const close = () => {
    markSeen(me.ulid, reason);
    setClosed(key);
  };
  const firstName = me.display_name?.trim().split(/\s+/)[0];

  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        onOpenAutoFocus={() => markSeen(me.ulid, reason)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document.querySelector<HTMLElement>('main h1')?.focus();
        }}
        className="mx-auto max-w-[600px] items-center gap-0 rounded-t-sheet border-t-0 px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center lg:left-[calc(6rem+env(safe-area-inset-left))]"
      >
        <span className="grid size-16 place-items-center rounded-full bg-warn-soft text-warn-ink">
          {reason === 'reverify_required' ? (
            <IdCard size={28} aria-hidden="true" />
          ) : (
            <CircleAlert size={28} aria-hidden="true" />
          )}
        </span>
        <SheetTitle className="mt-3 mb-1 text-section">
          {reason === 'reverify_required'
            ? firstName
              ? t('back.reverifyTitle', { name: firstName })
              : t('back.reverifyTitleNoName')
            : t('back.reviewTitle')}
        </SheetTitle>
        <SheetDescription className="mb-2 max-w-[340px] text-[0.9375rem]">
          {reason === 'reverify_required' ? t('back.reverify') : t('back.review')}
        </SheetDescription>
        {reason === 'reverify_required' ? (
          <>
            <Link to="/verify" onClick={close} className={stateButton}>
              {t('back.verify')}
            </Link>
            <button type="button" onClick={close} className={stateGhost}>
              {t('back.later')}
            </button>
          </>
        ) : (
          <button type="button" onClick={close} className={stateButton}>
            {t('back.ok')}
          </button>
        )}
      </SheetContent>
    </Sheet>
  );
}
