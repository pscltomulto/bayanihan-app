import { CircleCheck, Hourglass, ImageOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { stateButton, stateOutline, stateText } from '@/components/StateBlock';
import { cn } from '@/lib/utils';
import type { DraftPhoto } from '@/post/draft';
import { retryUpload, startUploads, useUploads } from '@/post/uploads';
import { offerInstall } from '@/pwa/useInstall';
import { points as format } from '@/tasks/format';
import type { PosterTask } from '@/tasks/types';

const postedKey = 'bayanihan.posted';

function firstPost() {
  try {
    if (localStorage.getItem(postedKey)) return false;
    localStorage.setItem(postedKey, '1');
    return true;
  } catch {
    return false;
  }
}

export function Posted({ task, photos }: { task: PosterTask; photos: DraftPhoto[] }) {
  const { t } = useTranslation();
  const held = task.moderation === 'held';
  const heading = useRef<HTMLHeadingElement | null>(null);
  const { items, busy } = useUploads(task.ulid);
  const retry = (index: number) => void retryUpload(task.ulid, index);

  useEffect(() => {
    heading.current?.focus();
    if (firstPost()) offerInstall();
  }, []);

  useEffect(() => {
    startUploads(task, photos);
  }, [task, photos]);

  const allSent = items.length > 0 && items.every((item) => item.state === 'added');

  return (
    <div className="grid justify-items-center gap-1 px-4 py-6 text-center">
      <span
        className={cn(
          'grid size-16 place-items-center rounded-full',
          held ? 'bg-soft text-fg' : 'bg-ok-soft text-ok-ink',
        )}
      >
        {held ? (
          <Hourglass size={30} aria-hidden="true" />
        ) : (
          <CircleCheck size={30} aria-hidden="true" />
        )}
      </span>
      <h2 ref={heading} tabIndex={-1} className="mt-3 mb-0 text-section focus:outline-none">
        {held ? t('post.done.held') : t('post.done.live')}
      </h2>
      <p className="m-0 mt-1 text-base font-bold wrap-anywhere">{task.title}</p>
      <p className="m-0 text-[0.9375rem] text-muted">
        <Trans
          i18nKey={held ? 'post.done.heldOnly' : 'post.done.heldUntil'}
          values={{ n: format(task.points) }}
          components={{ b: <b className="text-fg" /> }}
        />
      </p>
      {held && <p className={stateText}>{t('post.done.heldNote')}</p>}

      {items.length > 0 && (
        <ul
          aria-label={t('post.done.photos')}
          className="m-0 mt-3 grid w-full max-w-80 list-none gap-2 p-0 text-left"
        >
          {items.map((item, index) => (
            <li
              key={photos[index]!.id}
              className="rounded-control border border-line bg-card px-3 py-2 text-[0.875rem]"
            >
              {item.state === 'failed' ? (
                <div className="flex items-center gap-2">
                  <ImageOff size={18} aria-hidden="true" className="flex-none text-bad-ink" />
                  <div className="min-w-0 flex-1">
                    <p className="m-0 font-semibold text-bad-ink">
                      {t('post.done.failed', { n: index + 1 })}
                    </p>
                    <p className="m-0 text-muted">{t('post.done.failedNote')}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('post.done.retryLabel', { n: index + 1 })}
                    onClick={() => retry(index)}
                    className="min-h-11 flex-none rounded-control px-3 font-bold text-pri-ink disabled:text-muted"
                  >
                    {t('post.done.retry')}
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{t('post.done.photo', { n: index + 1 })}</span>
                  <span className={item.state === 'added' ? 'text-ok-ink' : 'text-muted'}>
                    {item.state === 'added'
                      ? t('post.done.added')
                      : item.state === 'sending'
                        ? t('post.done.adding', { percent: Math.round(item.progress * 100) })
                        : t('post.done.waiting')}
                  </span>
                </div>
              )}
              {item.state === 'sending' && (
                <span aria-hidden="true" className="mt-1.5 block h-1 rounded-full bg-soft">
                  <span
                    className="block h-1 rounded-full bg-pri"
                    style={{ width: `${Math.round(item.progress * 100)}%` }}
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {allSent ? t('post.done.sent') : ''}
      </p>

      <p className={cn(stateText, 'mt-3')}>{t('post.done.next')}</p>
      <Link to={`/tasks/${task.ulid}`} className={stateButton}>
        {t('post.done.see')}
      </Link>
      <Link to="/" className={stateOutline}>
        {t('post.done.browse')}
      </Link>
    </div>
  );
}
