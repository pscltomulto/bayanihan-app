import { CircleAlert, IdCard, Lock, UserRound, UserX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useMe } from '@/auth/session';
import { StateBlock, stateButton, stateGhost, stateText } from '@/components/StateBlock';
import { Placeholder } from './Placeholder';

// The U0 blocked screens (u0 §6), chosen by the API's post_blocked_reason; the form itself comes in I5.
export default function PostScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const reason = me?.post_blocked_reason;

  if (reason === 'tier_too_low') {
    return (
      <StateBlock
        tone="pri"
        icon={<UserRound size={28} aria-hidden="true" />}
        title={t('blocked.tierTitle')}
      >
        <p className={stateText}>{t('blocked.tier')}</p>
        <Link to="/profile" className={stateButton}>
          {t('blocked.complete')}
        </Link>
      </StateBlock>
    );
  }
  if (reason === 'reverify_required') {
    return (
      <StateBlock
        tone="warn"
        icon={<IdCard size={28} aria-hidden="true" />}
        title={t('blocked.reverifyTitle')}
      >
        <p className={stateText}>{t('blocked.reverify')}</p>
        <Link to="/verify" className={stateButton}>
          {t('blocked.verify')}
        </Link>
        <Link to="/" className={stateGhost}>
          {t('blocked.notNow')}
        </Link>
      </StateBlock>
    );
  }
  if (reason === 'dormant_review') {
    return (
      <StateBlock
        tone="warn"
        icon={<CircleAlert size={28} aria-hidden="true" />}
        title={t('blocked.reviewTitle')}
      >
        <p className={stateText}>{t('blocked.review')}</p>
        <Link to="/" className={stateButton}>
          {t('blocked.browse')}
        </Link>
      </StateBlock>
    );
  }
  if (reason === 'suspended') {
    return (
      <StateBlock
        tone="bad"
        icon={<Lock size={28} aria-hidden="true" />}
        title={t('blocked.suspendedTitle')}
      >
        <p className={stateText}>{t('blocked.suspended')}</p>
        {me?.suspended_reason && (
          <p className="m-0 max-w-[320px] rounded-control bg-soft px-3 py-2 text-left text-[0.875rem]">
            <strong>{t('profile.suspendedReason')}</strong> {me.suspended_reason}
          </p>
        )}
      </StateBlock>
    );
  }
  if (reason === 'closed') {
    return (
      <StateBlock
        tone="neutral"
        icon={<UserX size={28} aria-hidden="true" />}
        title={t('blocked.closedTitle')}
      >
        <p className={stateText}>{t('blocked.closed')}</p>
      </StateBlock>
    );
  }
  return <Placeholder />;
}
