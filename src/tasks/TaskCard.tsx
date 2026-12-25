import { createElement } from 'react';
import { Clock, MapPin, ShieldCheck, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { deadlineShort, distance, points, pointsSpoken } from './format';
import { categoryIcon } from './icons';
import type { FeedTask, UserBlock } from './types';

export function Money({ value, className }: { value: number; className?: string }) {
  return (
    <p className={cn('m-0 font-semibold text-pri tabular-nums', className)}>
      <span className="sr-only">{pointsSpoken(value)}</span>
      <span aria-hidden="true">
        <b className="text-[1.0625rem] font-extrabold">{points(value)}</b> pts{' '}
        <small className="text-[0.875rem] font-medium text-muted">· ₱{points(value)}</small>
      </span>
    </p>
  );
}

export const badge =
  'inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-[0.75rem] font-semibold whitespace-nowrap';

export function TrustChips({ user }: { user: UserBlock }) {
  const { t } = useTranslation();
  return (
    <>
      {user.verified && (
        <span className={cn(badge, 'bg-ok-soft whitespace-normal text-ok-ink')}>
          <ShieldCheck size={13} aria-hidden="true" className="flex-none" />
          {t('task.verified')}
        </span>
      )}
      {user.rating_count > 0 ? (
        <span className={cn(badge, 'bg-soft text-fg')}>
          <Star size={13} aria-hidden="true" className="fill-[#D97706] text-[#D97706]" />
          <span className="sr-only">
            {t('task.ratingSpoken', { avg: user.rating_avg, count: user.rating_count })}
          </span>
          <span aria-hidden="true">
            {user.rating_avg} · {user.rating_count}
          </span>
        </span>
      ) : (
        <span className={cn(badge, 'bg-soft text-pri-ink')}>{t('task.new')}</span>
      )}
    </>
  );
}

export function CategoryThumb({ icon, photo }: { icon: string; photo?: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-[56px] flex-none place-items-center overflow-hidden rounded-control bg-soft text-pri-ink"
    >
      {photo ? (
        <img src={photo} alt="" className="size-[56px] object-cover" />
      ) : (
        createElement(categoryIcon(icon), { size: 26, 'aria-hidden': true })
      )}
    </span>
  );
}

export function TaskCard({ task, now }: { task: FeedTask; now?: number }) {
  const { t } = useTranslation();
  return (
    <article className="relative grid grid-cols-[56px_minmax(0,1fr)] gap-3 rounded-card border border-line bg-card p-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus has-[a:focus:not(:focus-visible)]:outline-none">
      <CategoryThumb icon={task.category.icon} photo={task.cover_photo_url} />
      <div className="min-w-0">
        <h2 className="m-0 line-clamp-2 text-base leading-[1.3] font-semibold">
          <Link
            to={`/tasks/${task.ulid}`}
            className="text-fg no-underline outline-none after:absolute after:inset-0 after:rounded-card after:content-['']"
          >
            {task.title}
          </Link>
        </h2>
        <Money value={task.points} className="mt-1 text-[0.9375rem]" />
        <p className="mt-1 mb-0 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.875rem] text-muted">
          <span className="inline-flex items-center gap-1">
            <MapPin size={16} aria-hidden="true" />
            {task.barangay.name}
            {task.distance_km !== null && ` · ${distance(task.distance_km)}`}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock size={16} aria-hidden="true" />
            <span className="sr-only">{t('task.doBy')} </span>
            {deadlineShort(task.deadline_at, now)}
          </span>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted">
          {task.is_mine ? (
            <>
              <span className={cn(badge, 'bg-pri-soft text-pri-ink')}>{t('task.yours')}</span>
              <span>{t('task.applied', { count: task.applicant_count })}</span>
            </>
          ) : (
            <>
              <span className="font-medium text-fg">{task.poster.display_name}</span>
              <TrustChips user={task.poster} />
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export function TaskCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      data-testid="card-skeleton"
      className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 rounded-card border border-line bg-card p-3"
    >
      <span className="size-[56px] animate-pulse rounded-control bg-soft" />
      <span className="grid content-start gap-2 pt-1">
        <span className="h-4 w-4/5 animate-pulse rounded-full bg-soft" />
        <span className="h-4 w-1/3 animate-pulse rounded-full bg-soft" />
        <span className="h-3 w-1/2 animate-pulse rounded-full bg-soft" />
      </span>
    </div>
  );
}
