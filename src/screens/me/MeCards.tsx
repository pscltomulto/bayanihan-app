import { useQuery } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, Clock, Lock, ShieldCheck, Star, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Me } from '@/api/types';
import { localPhoneShown, monthYear, sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { verificationQuery } from './verification';

type Tone = 'neutral' | 'pri' | 'ok' | 'warn' | 'bad';

const tones: Record<Tone, string> = {
  neutral: 'bg-soft text-fg',
  pri: 'bg-pri-soft text-pri-ink',
  ok: 'bg-ok-soft text-ok-ink',
  warn: 'bg-warn-soft text-warn-ink',
  bad: 'bg-bad-soft text-bad-ink',
};

export function Badge({
  tone,
  icon,
  children,
}: {
  tone: Tone;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-[0.75rem] font-semibold',
        tones[tone],
      )}
    >
      {icon}
      {children}
    </span>
  );
}

const primarySmall =
  'inline-flex min-h-11 items-center rounded-control bg-pri px-3 text-[0.875rem] font-bold text-pri-fg';
const textLink = 'inline-flex min-h-11 items-center text-[0.875rem] font-bold text-pri-ink';

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return `${words[0]![0]}${words.length > 1 ? words.at(-1)![0] : ''}`.toUpperCase();
}

export function band(standing: number) {
  return standing >= 80 ? 'good' : standing >= 50 ? 'fair' : 'low';
}

export function MeHeader({ me }: { me: Me }) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState<string | null>(null);
  const tierBadge =
    me.tier === 2 ? (
      <Badge tone="ok" icon={<ShieldCheck size={13} aria-hidden="true" />}>
        {t('me.tier2')}
      </Badge>
    ) : me.tier === 1 ? (
      <Badge tone="pri" icon={<UserRound size={13} aria-hidden="true" />}>
        {t('me.tier1')}
      </Badge>
    ) : (
      <Badge tone="neutral">{t('me.tier0')}</Badge>
    );

  return (
    <div className="mx-4 mb-3 flex items-start gap-3 lg:mx-6">
      {me.photo_url && me.photo_url !== broken ? (
        <img
          src={me.photo_url}
          alt=""
          onError={() => setBroken(me.photo_url)}
          className="size-12 flex-none rounded-full object-cover"
        />
      ) : (
        <span className="grid size-12 flex-none place-items-center rounded-full bg-pri-soft text-[1rem] font-bold text-pri-ink">
          {me.display_name ? initials(me.display_name) : <UserRound size={22} aria-hidden="true" />}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[1rem] font-bold">{me.display_name ?? t('me.yourProfile')}</p>
        <p className="m-0 text-[0.875rem] text-muted">
          {me.tier === 0
            ? localPhoneShown(me.phone)
            : me.barangay
              ? t('me.since', { barangay: me.barangay.name, month: monthYear(me.created_at) })
              : t('me.sinceNoBarangay', { month: monthYear(me.created_at) })}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {tierBadge}
          {me.tier > 0 && (
            <Badge
              tone={
                band(me.stats.standing) === 'good'
                  ? 'ok'
                  : band(me.stats.standing) === 'fair'
                    ? 'warn'
                    : 'bad'
              }
            >
              {t('me.standing', {
                value: me.stats.standing,
                band: t(`me.${band(me.stats.standing)}`),
              })}
            </Badge>
          )}
          {me.stats.rating_count > 0 && (
            <Badge tone="neutral" icon={<Star size={13} aria-hidden="true" />}>
              <span aria-hidden="true">
                {t('meHub.rating', { avg: me.stats.rating_avg, count: me.stats.rating_count })}
              </span>
              <span className="sr-only">
                {t('meHub.ratingLabel', { avg: me.stats.rating_avg, count: me.stats.rating_count })}
              </span>
            </Badge>
          )}
        </div>
        <p className="mt-1.5 mb-0 flex items-center gap-1 text-[0.75rem] text-muted">
          <Lock size={12} aria-hidden="true" />
          {t('me.onlyYou')}
        </p>
      </div>
    </div>
  );
}

function Card({
  id,
  title,
  badge,
  warm = false,
  children,
}: {
  id: string;
  title: string;
  badge?: ReactNode;
  warm?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'mx-4 mb-3 rounded-card border p-3 lg:mx-6',
        warm ? 'border-transparent bg-warn-soft' : 'border-line bg-card',
      )}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="m-0 text-[0.9375rem] font-bold">
          {title}
        </h2>
        {badge}
      </div>
      {children}
    </section>
  );
}

function Progress({ done, of }: { done: number; of: number }) {
  return (
    <div aria-hidden="true" className="mb-2 h-1.5 overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full bg-pri" style={{ width: `${(done / of) * 100}%` }} />
    </div>
  );
}

const small = 'm-0 text-[0.8125rem] leading-[1.4]';

export function StatusCard({ me }: { me: Me }) {
  const { t, i18n } = useTranslation();
  const checked = me.tier > 0 && me.verification !== null;
  const verification = useQuery({ ...verificationQuery, enabled: checked });
  const tiers = (
    <Link to="/tiers" className={textLink}>
      {t('me.tiersLink')}
      <span aria-hidden="true">&nbsp;›</span>
    </Link>
  );

  if (me.status === 'suspended') {
    return (
      <Card
        id="me-card"
        warm
        title={t('meHub.suspendedTitle')}
        badge={
          <Badge tone="bad" icon={<Lock size={13} aria-hidden="true" />}>
            {t('meHub.suspended')}
          </Badge>
        }
      >
        {me.suspended_reason && (
          <p className={small}>
            <Trans
              i18nKey="meHub.suspendedReason"
              values={{ reason: me.suspended_reason }}
              components={{ api: <span lang={i18n.language === 'fil' ? 'en' : undefined} /> }}
            />
          </p>
        )}
        <p className={cn(small, 'mt-1')}>{t('meHub.suspendedText')}</p>
        <Link to="/me/help" className={textLink}>
          {t('meHub.help')}
          <span aria-hidden="true">&nbsp;›</span>
        </Link>
      </Card>
    );
  }

  if (me.tier === 0) {
    const done = 5 - me.missing.length;
    return (
      <Card
        id="me-card"
        title={t('me.finishTitle')}
        badge={
          <span className="text-[0.75rem] font-semibold text-muted">
            {t('profile.progress', { done })}
          </span>
        }
      >
        <Progress done={done} of={5} />
        <p className={cn(small, 'text-muted')}>{t('me.finishText')}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Link to="/profile" className={primarySmall}>
            {t('me.continue')}
          </Link>
          {tiers}
        </div>
      </Card>
    );
  }

  if (me.post_blocked_reason === 'dormant_review') {
    return (
      <Card
        id="me-card"
        warm
        title={t('me.reviewTitle')}
        badge={
          <Badge tone="warn" icon={<Clock size={13} aria-hidden="true" />}>
            {t('me.inProgress')}
          </Badge>
        }
      >
        <p className={small}>{t('me.reviewText')}</p>
      </Card>
    );
  }

  if (me.tier === 2 && me.reverify_required) {
    return (
      <Card
        id="me-card"
        warm
        title={t('me.againTitle')}
        badge={
          <Badge tone="warn" icon={<CircleAlert size={13} aria-hidden="true" />}>
            {t('me.needed')}
          </Badge>
        }
      >
        <p className={small}>{t('me.againText')}</p>
        <div className="mt-2">
          <Link to="/verify" className={primarySmall}>
            {t('me.verify')}
          </Link>
        </div>
      </Card>
    );
  }

  const status = me.verification?.status;
  if (status === 'pending') {
    const sent = verification.data?.submitted_at;
    return (
      <Card
        id="me-card"
        title={t('me.checkTitle')}
        badge={
          <Badge tone="warn" icon={<Clock size={13} aria-hidden="true" />}>
            {t('me.pending')}
          </Badge>
        }
      >
        <p className={cn(small, 'text-muted')}>
          {sent ? t('me.pendingSent', { when: sentAt(sent) }) : t('me.pendingSoon')}
        </p>
      </Card>
    );
  }
  if (status === 'rejected') {
    const reason = verification.data?.reject_reason;
    return (
      <Card
        id="me-card"
        title={t('me.checkTitle')}
        badge={
          <Badge tone="bad" icon={<CircleAlert size={13} aria-hidden="true" />}>
            {t('me.rejected')}
          </Badge>
        }
      >
        {reason && <p className={cn(small, 'text-muted')}>{t(`reject.${reason}`)}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {reason !== 'underage' && (
            <Link to="/verify" className={primarySmall}>
              {t('me.sendNew')}
            </Link>
          )}
          <Link to="/verify/status" className={textLink}>
            {t('me.details')}
          </Link>
        </div>
      </Card>
    );
  }
  if (me.tier === 2) {
    return (
      <Card
        id="me-card"
        title={t('me.checkTitle')}
        badge={
          <Badge tone="ok" icon={<CircleCheck size={13} aria-hidden="true" />}>
            {t('me.approved')}
          </Badge>
        }
      >
        <p className={cn(small, 'text-muted')}>{t('me.approvedText')}</p>
      </Card>
    );
  }
  return (
    <Card
      id="me-card"
      title={t('me.nextTitle')}
      badge={<span className="text-[0.75rem] font-semibold text-muted">{t('me.youAreTier1')}</span>}
    >
      <Progress done={2} of={3} />
      <p className={cn(small, 'text-muted')}>{t('me.nextText')}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Link to="/verify" className={primarySmall}>
          {t('me.verify')}
        </Link>
        {tiers}
      </div>
    </Card>
  );
}
