import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Ellipsis, MessageSquare, Star, UserX } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { useMe } from '@/auth/session';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  MoreMenu,
  ReportedChip,
  ReportSheet,
  reportToast,
  type ReportTarget,
} from '@/screens/trust/Report';
import { reportedAt } from '@/trust/reported';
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

function ReviewsFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const throttled = isApiError(error, 'TOO_MANY_REQUESTS') ? error : null;
  const until = useMemo(
    () => (throttled ? deadlineIn(throttled.retryAfter ?? 60) : null),
    [throttled],
  );
  const left = useCountdown(until);
  if (left > 0) {
    return (
      <p role="status" className="m-0 py-3 text-center text-[0.875rem] text-warn-ink">
        <Trans
          i18nKey="user.reviewsTooMany"
          components={{
            time: <span className="font-semibold tabular-nums">{formatCountdown(left)}</span>,
          }}
        />
      </p>
    );
  }
  return (
    <div role="alert" className="grid justify-items-center py-3">
      <p className="m-0 text-[0.875rem] text-muted">{t('user.reviewsFailed')}</p>
      <button type="button" onClick={onRetry} className="mt-1 min-h-11 font-bold text-pri-ink">
        {t('common.tryAgain')}
      </button>
    </div>
  );
}

function Reviews({
  ulid,
  count,
  onMore,
}: {
  ulid: string;
  count: number;
  onMore: (review: Review, button: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation();
  const me = useMe();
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
  const client = useQueryClient();
  const reviews = list.data?.pages.flatMap((page) => page.data) ?? [];
  // Try again starts the list over, so a cursor the API refused (422) is not sent again.
  const retry = () => void client.resetQueries({ queryKey: ['ratings', ulid], exact: true });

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
      ) : list.isError && reviews.length === 0 ? (
        <ReviewsFailed error={list.error} onRetry={retry} />
      ) : reviews.length === 0 ? (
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
                      {me && review.from.ulid !== me.ulid && (
                        <button
                          type="button"
                          aria-label={t('report.reviewMore', { name: review.from.display_name })}
                          onClick={(event) => onMore(review, event.currentTarget)}
                          className="-my-2 ml-auto grid size-11 flex-none place-items-center rounded-full text-muted"
                        >
                          <Ellipsis size={18} aria-hidden="true" />
                        </button>
                      )}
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
          {list.isFetchNextPageError && <ReviewsFailed error={list.error} onRetry={retry} />}
          {list.hasNextPage && !list.isFetchingNextPage && !list.isFetchNextPageError && (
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

function Body({
  person,
  onReviewMore,
}: {
  person: PublicProfile;
  onReviewMore: (review: Review, button: HTMLButtonElement) => void;
}) {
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
      <Reviews ulid={person.ulid} count={person.rating_count} onMore={onReviewMore} />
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
  const [menu, setMenu] = useState<'person' | Review | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [reported, setReported] = useState(() => reportedAt('user', ulid));
  const more = useRef<HTMLButtonElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const navigate = useNavigate();
  const me = useMe();
  const data = person.data;
  const own = !!me && me.ulid === ulid;
  const name = data?.display_name ?? '';
  const reportPerson = (): ReportTarget => ({
    type: 'user',
    target: ulid,
    title: t('report.person', { name }),
    notTold: name,
  });
  const reportReview = (review: Review): ReportTarget => ({
    type: 'rating',
    target: review.ulid,
    title: t('report.review'),
    notTold: review.from.display_name ?? '',
  });

  return (
    <div className="mx-auto w-full max-w-[600px] pb-6 lg:mx-0 lg:px-2">
      <SubBar
        title={own ? t('editProfile.ownTitle') : t('user.title')}
        actions={
          data &&
          me &&
          me.ulid !== data.ulid && (
            <button
              ref={more}
              type="button"
              aria-label={t('user.more')}
              onClick={() => {
                opener.current = more.current;
                setMenu('person');
              }}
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
            {own && (
              <p className="m-0 mb-3 rounded-control bg-pri-soft px-3 py-2 text-[0.875rem] text-pri-ink">
                {t('editProfile.ownNote')}
              </p>
            )}
            {reported && <ReportedChip at={reported} />}
            <Body
              person={data}
              onReviewMore={(review, button) => {
                opener.current = button;
                setMenu(review);
              }}
            />
          </div>
          <MoreMenu
            open={!!menu}
            onOpenChange={(open) => !open && setMenu(null)}
            returnFocusTo={opener}
            title={menu === 'person' || !menu ? name : (menu.from.display_name ?? '')}
            items={[
              {
                label:
                  menu === 'person' || !menu ? t('report.person', { name }) : t('report.review'),
                onSelect: () => {
                  setReport(menu === 'person' || !menu ? reportPerson() : reportReview(menu));
                  setMenu(null);
                },
              },
            ]}
          />
          <ReportSheet
            report={report}
            onOpenChange={(open) => !open && setReport(null)}
            returnFocusTo={opener}
            onSent={(sent) => {
              if (report?.type === 'user') setReported(sent.at);
              void navigate('.', { replace: true, state: { toast: reportToast(t, sent) } });
            }}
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
