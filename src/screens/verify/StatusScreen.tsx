import { useQuery } from '@tanstack/react-query';
import {
  CircleAlert,
  CircleX,
  Clock,
  IdCard,
  Info,
  ShieldCheck,
  Sun,
  UserRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { dayMonth, sentAt } from '@/lib/format';
import { AuthScreen, primaryButton } from '@/screens/auth/AuthScreen';
import { verificationQuery, type RejectReason } from '@/screens/me/verification';

function Tips({ items }: { items: { icon: ReactNode; text: string }[] }) {
  return (
    <ul className="m-0 mt-2 grid w-full list-none gap-2 p-0 text-left text-[0.875rem]">
      {items.map(({ icon, text }) => (
        <li key={text} className="grid grid-cols-[28px_minmax(0,1fr)] items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-[8px] bg-pri-soft text-pri-ink">
            {icon}
          </span>
          {text}
        </li>
      ))}
    </ul>
  );
}

const fixes: Record<Exclude<RejectReason, 'underage'>, { action: string; to: string }> = {
  blurry: { action: 'check.sendNew', to: '/verify' },
  name_mismatch: { action: 'check.fixName', to: '/profile?field=display_name' },
  expired: { action: 'check.sendDifferent', to: '/verify' },
  other: { action: 'check.sendNew', to: '/verify' },
};

export default function StatusScreen() {
  const { t } = useTranslation();
  const check = useQuery(verificationQuery);
  const data = check.data;
  const reason = data?.status === 'rejected' ? (data.reject_reason ?? 'other') : null;
  const fix = reason && reason !== 'underage' ? fixes[reason] : null;

  const footer =
    data?.status === 'pending' ? (
      <Link to="/" className={primaryButton}>
        {t('check.backToBrowsing')}
      </Link>
    ) : data?.status === 'approved' ? (
      <Link to="/me" className={primaryButton}>
        {t('check.backToMe')}
      </Link>
    ) : fix ? (
      <Link to={fix.to} className={primaryButton}>
        {t(fix.action)}
      </Link>
    ) : undefined;

  return (
    <AuthScreen copy="check" back="/me" barTitle title={t('check.title')} footer={footer}>
      {check.isPending ? (
        <div
          data-testid="check-skeleton"
          aria-hidden="true"
          className="grid justify-items-center gap-3 pt-6"
        >
          <span className="size-14 rounded-full bg-soft" />
          <span className="h-3 w-1/2 rounded-full bg-soft" />
          <span className="h-3 w-2/3 rounded-full bg-soft" />
        </div>
      ) : check.isError ? (
        <StateBlock
          tone="bad"
          icon={<CircleAlert size={28} aria-hidden="true" />}
          title={t('check.errorTitle')}
          className="pt-16"
        >
          <p className={stateText}>{t('check.error')}</p>
          <button type="button" onClick={() => void check.refetch()} className={stateButton}>
            {t('common.tryAgain')}
          </button>
        </StateBlock>
      ) : !data ? (
        <StateBlock
          tone="pri"
          icon={<IdCard size={28} aria-hidden="true" />}
          title={t('check.noneTitle')}
          className="pt-16"
        >
          <p className={stateText}>{t('check.none')}</p>
          <Link to="/verify" className={stateButton}>
            {t('check.verify')}
          </Link>
        </StateBlock>
      ) : data.status === 'pending' ? (
        <StateBlock
          tone="warn"
          icon={<Clock size={28} aria-hidden="true" />}
          title={t('check.pendingTitle')}
        >
          <p className={stateText}>{t('check.pending', { when: sentAt(data.submitted_at) })}</p>
        </StateBlock>
      ) : data.status === 'approved' ? (
        <StateBlock
          tone="ok"
          icon={<ShieldCheck size={28} aria-hidden="true" />}
          title={t('check.approvedTitle')}
        >
          <p className={stateText}>
            {t('check.approved', { when: dayMonth(data.reviewed_at ?? data.submitted_at) })}
          </p>
        </StateBlock>
      ) : (
        <StateBlock
          tone="bad"
          icon={<CircleX size={28} aria-hidden="true" />}
          title={t('check.rejectedTitle')}
        >
          <p className="m-0 mt-1 w-full rounded-control bg-soft px-3 py-2 text-left text-[0.875rem]">
            <strong>{t('check.reason')}</strong> {t(`reject.${reason}`)}
          </p>
          {reason === 'blurry' && (
            <Tips
              items={[
                { icon: <Sun size={16} aria-hidden="true" />, text: t('check.tipLight') },
                { icon: <IdCard size={16} aria-hidden="true" />, text: t('check.tipCorners') },
              ]}
            />
          )}
          {reason === 'name_mismatch' && (
            <Tips
              items={[
                { icon: <UserRound size={16} aria-hidden="true" />, text: t('check.tipName') },
              ]}
            />
          )}
          {reason === 'expired' && (
            <Tips
              items={[
                { icon: <IdCard size={16} aria-hidden="true" />, text: t('check.tipExpired') },
              ]}
            />
          )}
          {reason === 'other' && (
            <Tips
              items={[{ icon: <Info size={16} aria-hidden="true" />, text: t('check.tipOther') }]}
            />
          )}
          {reason === 'underage' && (
            <>
              <p className={`${stateText} mt-3`}>{t('check.underage')}</p>
              <Link to="/me" className={stateOutline}>
                {t('check.backToMe')}
              </Link>
            </>
          )}
        </StateBlock>
      )}
    </AuthScreen>
  );
}
