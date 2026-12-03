import { useQuery } from '@tanstack/react-query';
import { Check, Clock, IdCard, Plus, Smile, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';
import type { MissingField } from '@/api/types';
import { useMe } from '@/auth/session';
import { Alert } from '@/components/forms/FormAlert';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AuthScreen, PrimaryButton } from '@/screens/auth/AuthScreen';
import { verificationQuery } from '@/screens/me/verification';
import { canUseCamera } from './device';
import { idTypes, useVerifyFlow, type IdType } from './flow';

const fields: MissingField[] = ['display_name', 'photo', 'barangay', 'bio'];

export default function IntroScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const { draft, update } = useVerifyFlow();
  const pending = me?.verification?.status === 'pending';
  const rejected = me?.verification?.status === 'rejected';
  const check = useQuery({ ...verificationQuery, enabled: pending || rejected });

  if (!me || (rejected && check.isPending)) {
    return <AuthScreen copy="verify" back="/me" barTitle title={t('verify.title')} />;
  }
  if (me.tier === 2 && !me.reverify_required) return <Navigate to="/verify/status" replace />;
  if (rejected && check.data?.reject_reason === 'underage') {
    return <Navigate to="/verify/status" replace />;
  }

  if (me.tier === 0) {
    return (
      <AuthScreen copy="verify" back="/me" barTitle title={t('verify.title')}>
        <StateBlock
          tone="pri"
          icon={<UserRound size={28} aria-hidden="true" />}
          title={t('verify.profileFirstTitle')}
          className="pt-12"
        >
          <p className={stateText}>{t('verify.profileFirst')}</p>
          <ul className="m-0 mb-2 grid list-none gap-1.5 p-0 text-left text-[0.875rem]">
            {(['phone', ...fields] as const).map((key) => {
              const done = key === 'phone' || !me.missing.includes(key);
              return (
                <li
                  key={key}
                  className={cn('flex items-center gap-2', done && 'font-medium text-ok-ink')}
                >
                  {done ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <Plus size={16} aria-hidden="true" />
                  )}
                  {t(`firstRun.${key}`)}
                  <span className="sr-only">{done ? t('firstRun.done') : t('firstRun.todo')}</span>
                </li>
              );
            })}
          </ul>
          <Link to="/profile" className={stateButton}>
            {t('verify.completeProfile')}
          </Link>
        </StateBlock>
      </AuthScreen>
    );
  }

  if (pending) {
    const sent = check.data?.submitted_at;
    return (
      <AuthScreen copy="verify" back="/me" barTitle title={t('verify.title')}>
        <StateBlock
          tone="warn"
          icon={<Clock size={28} aria-hidden="true" />}
          title={t('verify.waitingTitle')}
          className="pt-16"
        >
          <p className={stateText}>
            {sent ? t('verify.waiting', { when: sentAt(sent) }) : t('verify.waitingSoon')}
          </p>
          <Link to="/verify/status" className={stateButton}>
            {t('verify.seeCheck')}
          </Link>
        </StateBlock>
      </AuthScreen>
    );
  }

  const needs = [
    { icon: IdCard, text: t('verify.needId') },
    { icon: Smile, text: t('verify.needSelfie') },
    { icon: Clock, text: t('verify.needTime') },
  ];

  return (
    <AuthScreen
      copy="verify"
      back="/me"
      barTitle
      title={t('verify.title')}
      footer={
        <>
          {!draft.agreed && (
            <p
              id="verify-tick"
              className="m-0 mb-1 text-center text-[0.8125rem] text-muted lg:mt-3"
            >
              {t('verify.tick')}
            </p>
          )}
          <PrimaryButton
            type="button"
            disabled={!draft.agreed}
            onClick={() => void navigate(canUseCamera() ? '/verify/camera/id' : '/verify/photos')}
          >
            {t('verify.takeId')}
          </PrimaryButton>
        </>
      }
    >
      {me.reverify_required && (
        <Alert tone="warn" icon={IdCard} className="mb-3">
          <strong>{t('verify.againLead')}</strong> {t('verify.again')}
        </Alert>
      )}
      <ul className="m-0 mb-4 grid list-none gap-3 p-0 text-[0.875rem]">
        {needs.map(({ icon: Icon, text }) => (
          <li key={text} className="grid grid-cols-[32px_minmax(0,1fr)] items-center gap-3">
            <span className="grid size-8 place-items-center rounded-[8px] bg-pri-soft text-pri-ink">
              <Icon size={16} aria-hidden="true" />
            </span>
            {text}
          </li>
        ))}
      </ul>
      <label htmlFor="id-type" className="mb-1.5 block text-[0.875rem] font-semibold">
        {t('verify.type')}
      </label>
      <select
        id="id-type"
        value={draft.idType}
        onChange={(event) => update({ idType: event.target.value as IdType })}
        className="mb-4 block min-h-12 w-full rounded-control border border-line-strong bg-card px-3 text-base text-fg"
      >
        {idTypes.map((type) => (
          <option key={type} value={type}>
            {t(`verify.types.${type}`)}
          </option>
        ))}
      </select>
      <label className="flex items-start gap-3 text-[0.875rem] leading-[1.45]">
        <input
          type="checkbox"
          checked={draft.agreed}
          onChange={(event) => update({ agreed: event.target.checked })}
          aria-describedby={draft.agreed ? undefined : 'verify-tick'}
          className="mt-0.5 size-6 flex-none accent-pri"
        />
        <span>{t('verify.consent')}</span>
      </label>
    </AuthScreen>
  );
}
