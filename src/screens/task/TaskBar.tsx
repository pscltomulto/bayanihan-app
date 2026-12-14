import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link } from 'react-router';
import type { Me } from '@/api/types';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { cn } from '@/lib/utils';
import { deadlineLong } from '@/tasks/format';
import type { TaskDetail } from '@/tasks/types';

const action = cn(primaryButton, 'mt-1 lg:max-w-80');
const quiet =
  'mt-1 flex min-h-12 w-full items-center justify-center rounded-control bg-soft px-4 text-[0.9375rem] font-bold text-muted lg:max-w-80';

type State = { note?: ReactNode; to?: string; label: string };

function state(task: TaskDetail, me: Me, online: boolean, t: TFunction): State {
  const again = `/tasks/${task.ulid}`;
  if (task.my_role === 'poster') {
    return {
      note: t('bar.yours', { count: task.applicant_count }),
      to: task.status === 'open' ? `/tasks/${task.ulid}/applicants` : '/my-tasks',
      label: t('bar.manage'),
    };
  }
  if (me.status !== 'active') return { note: t('bar.suspended'), label: t('bar.apply') };
  const application = task.my_application?.status;
  if (application === 'withdrawn') return { note: t('bar.withdrew'), label: t('bar.appliedOnce') };
  if (application === 'released') return { note: t('bar.released'), label: t('bar.cantAgain') };
  if (application === 'pending' || application === 'accepted' || task.my_role === 'worker') {
    return {
      note: t('bar.applied', { when: deadlineLong(task.deadline_at) }),
      to: task.my_application ? `/applications/${task.my_application.ulid}` : '/my-tasks',
      label: t('bar.seeApplication'),
    };
  }
  if (Date.parse(task.deadline_at) <= Date.now()) {
    return { note: t('bar.deadlineNote'), label: t('bar.deadline') };
  }
  // Full and closed by the poster read the same until the API says which (deviation D3).
  if (!task.applications_open || application)
    return { note: t('bar.closedNote'), label: t('bar.closed') };
  if (!online) return { note: t('bar.offline'), label: t('bar.apply') };
  if (me.tier === 0) {
    return {
      note: t('bar.profile', { done: 5 - me.missing.length }),
      to: `/profile?return=${encodeURIComponent(again)}`,
      label: t('bar.finish'),
    };
  }
  return { to: `${again}/apply`, label: t('bar.apply') };
}

export function TaskBar({ task, me }: { task: TaskDetail; me: Me }) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const { note, to, label } = state(task, me, online, t);
  return (
    <section
      aria-label={t('bar.region')}
      className="sticky bottom-0 z-10 border-t border-line bg-card px-4 pt-1 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:static lg:border-t-0 lg:bg-transparent lg:pt-3"
    >
      {note && <p className="m-0 mt-2 text-[0.875rem] text-fg">{note}</p>}
      {to ? (
        <Link to={to} className={action}>
          {label}
        </Link>
      ) : (
        <button type="button" disabled className={quiet}>
          {label}
        </button>
      )}
    </section>
  );
}
