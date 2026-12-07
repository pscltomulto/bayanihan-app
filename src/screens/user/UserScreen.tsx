import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { CircleAlert, Ellipsis, MessageSquare, Star, UserX } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ReportSheet } from '@/screens/task/TaskParts';
import { initials } from '@/tasks/format';
import { badge, TrustChips } from '@/tasks/TaskCard';
import type { Page, PublicProfile, Review } from '@/tasks/types';

const monthYear = (iso: string) =>
  new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Manila',
  }).format(new Date(iso));

const dayMonth = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Manila',
  }).format(new Date(iso));

function Avatar({
  name,
  photo,
  size,
}: {
  name: string | null;
  photo: string | null;
  size: number;
}) {
  return photo ? (
    <img
      src={photo}
      alt=""
      style={{ width: size, height: size }}
      className="flex-none rounded-full object-cover"
    />
  ) : (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        'grid flex-none place-items-center rounded-full font-bold',
        size > 40 ? 'bg-pri-soft text-[1.125rem] text-pri-ink' : 'bg-soft text-[0.75rem] text-fg',
      )}
    >
      {initials(name)}
    </span>
  );
}

function Reviews({ ulid, count }: { ulid: string; count: number }) {
  const { t } = useTranslation();
  const list = useInfiniteQuery({
    queryKey: ['ratings', ulid],
    queryFn: ({ pageParam, signal }) =>
      api<Page<Review>>(
        `/users/${encodeURIComponent(ulid)}/ratings${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.next_cursor,
  });
  const reviews = list.data?.pages.flatMap((page) => page.data) ?? [];

  return (
    <section aria-labelledby="reviews-title" className="mt-4">
      <h3 id="reviews-title" className="m-0 mb-2 text-[1.0625rem] font-bold">
        {count > 0 ? t('user.reviewsCount', { count }) : t('user.reviews')}
      </h3>
      {list.isPending ? (
        <div aria-hidden="true" className="grid gap-2">
          {[0, 1].map((index) => (
            <span key={index} className="h-20 rounded-card bg-soft" />
          ))}
        </div>
      ) : reviews.length === 0 && !list.isError ? (
        <StateBlock
          icon={<MessageSquare size={26} aria-hidden="true" />}
          tone="neutral"
          title={t('user.noneTitle')}
        >
          <p className={stateText}>{t('user.none')}</p>
        </StateBlock>
      ) : (
        <>
          <ul className="m-0 grid list-none gap-0 p-0">
            {reviews.map((review) => (
              <li key={review.ulid} className="border-b border-line py-3 last:border-b-0">
                <article className="flex gap-2.5">
                  <Avatar name={review.from.display_name} photo={review.from.photo_url} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.875rem]">
                      <b className="text-fg">{review.from.display_name}</b>
                      <span className="text-muted">{dayMonth(review.created_at)}</span>
                      <span className={cn(badge, 'bg-soft text-fg')}>
                        {review.role_of_rated === 'worker'
                          ? t('user.asWorker')
                          : t('user.asPoster')}
                      </span>
                    </p>
                    <p
                      className="m-0 mt-1 flex gap-0.5"
                      role="img"
                      aria-label={t('user.stars', { stars: review.stars })}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          size={14}
                          aria-hidden="true"
                          className={
                            n <= review.stars ? 'fill-[#D97706] text-[#D97706]' : 'text-line-strong'
                          }
                        />
                      ))}
                    </p>
                    {review.comment && (
                      <p className="m-0 mt-1 text-[0.9375rem] wrap-anywhere">{review.comment}</p>
                    )}
                  </div>
                </article>
              </li>
            ))}
          </ul>
          {list.isFetchingNextPage && (
            <p role="status" className="m-0 py-2 text-center text-[0.875rem] text-muted">
              {t('user.loadingMore')}
            </p>
          )}
          {list.hasNextPage && !list.isFetchingNextPage && (
            <button
              type="button"
              onClick={() => void list.fetchNextPage()}
              className="mt-2 min-h-11 w-full rounded-control border border-line bg-card px-4 text-[0.875rem] font-bold text-fg"
            >
              {t('user.more_reviews')}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Body({ person }: { person: PublicProfile }) {
  const { t } = useTranslation();
  const since = monthYear(person.member_since);
  return (
    <>
      <div className="flex items-center gap-3">
        <Avatar name={person.display_name} photo={person.photo_url} size={56} />
        <div className="min-w-0">
          <h2 className="m-0 text-[1.25rem] font-bold wrap-anywhere">{person.display_name}</h2>
          <p className="m-0 mt-0.5 text-[0.875rem] text-muted">
            {person.barangay
              ? t('user.where', { place: person.barangay.name, since })
              : t('user.since', { since })}
          </p>
        </div>
      </div>
      <p className="m-0 mt-3 flex flex-wrap gap-1.5">
        <TrustChips user={person} />
        <span className={cn(badge, 'bg-soft text-fg')}>
          {t('user.done', { count: person.tasks_done })}
        </span>
        <span className={cn(badge, 'bg-soft text-fg')}>
          {t('user.posted', { count: person.tasks_posted })}
        </span>
      </p>
      {person.bio && <p className="m-0 mt-3 text-base leading-6 wrap-anywhere">{person.bio}</p>}
      <Reviews ulid={person.ulid} count={person.rating_count} />
    </>
  );
}

export default function UserScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const person = useQuery({
    queryKey: ['user', ulid],
    queryFn: async ({ signal }) =>
      (await api<{ data: PublicProfile }>(`/users/${encodeURIComponent(ulid)}`, { signal })).data,
  });
  const [reporting, setReporting] = useState(false);
  const more = useRef<HTMLButtonElement | null>(null);
  const data = person.data;

  return (
    <div className="mx-auto w-full max-w-[600px] pb-6 lg:mx-0 lg:px-2">
      <SubBar
        title={t('user.title')}
        actions={
          data && (
            <button
              ref={more}
              type="button"
              aria-label={t('user.more')}
              onClick={() => setReporting(true)}
              className="grid size-11 flex-none place-items-center rounded-full text-fg"
            >
              <Ellipsis size={22} aria-hidden="true" />
            </button>
          )
        }
      />
      {data ? (
        <>
          <OfflineBanner
            lead={t('offline.lead')}
            message={t('user.offline', { time: clock(person.dataUpdatedAt) })}
          />
          <div className="px-4 pt-1">
            <Body person={data} />
          </div>
          <ReportSheet
            open={reporting}
            onOpenChange={setReporting}
            returnFocusTo={more}
            title={data.display_name ?? ''}
            label={t('user.report')}
            note={t('user.reportNote')}
          />
        </>
      ) : person.isPending ? (
        <div data-testid="profile-skeleton" aria-hidden="true" className="grid gap-3 px-4 pt-1">
          <span className="size-14 rounded-full bg-soft" />
          <span className="h-5 w-1/2 rounded-full bg-soft" />
          <span className="h-4 w-2/3 rounded-full bg-soft" />
          <span className="h-20 w-full rounded-card bg-soft" />
        </div>
      ) : isApiError(person.error, 'NOT_FOUND') ? (
        <StateBlock
          icon={<UserX size={28} aria-hidden="true" />}
          tone="neutral"
          title={t('user.goneTitle')}
        >
          <p className={stateText}>{t('user.gone')}</p>
        </StateBlock>
      ) : (
        <StateBlock
          icon={<CircleAlert size={28} aria-hidden="true" />}
          tone="bad"
          title={t('user.errorTitle')}
        >
          <p className={stateText}>{t('user.error')}</p>
          <button type="button" onClick={() => void person.refetch()} className={stateButton}>
            {t('common.tryAgain')}
          </button>
        </StateBlock>
      )}
    </div>
  );
}
