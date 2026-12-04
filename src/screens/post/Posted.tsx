import { CircleCheck, Hourglass } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { StateBlock, stateButton, stateOutline, stateText } from '@/components/StateBlock';
import type { DraftPhoto } from '@/post/draft';
import { points as format } from '@/tasks/format';
import type { PosterTask } from '@/tasks/types';

export function Posted({ task }: { task: PosterTask; photos: DraftPhoto[] }) {
  const { t } = useTranslation();
  const held = task.moderation === 'held';
  return (
    <StateBlock
      icon={
        held ? (
          <Hourglass size={30} aria-hidden="true" />
        ) : (
          <CircleCheck size={30} aria-hidden="true" />
        )
      }
      tone={held ? 'neutral' : 'ok'}
      title={held ? t('post.done.held') : t('post.done.live')}
    >
      <p className="m-0 mt-1 text-base font-bold wrap-anywhere">{task.title}</p>
      <p className="m-0 text-[0.9375rem] text-muted">
        <Trans
          i18nKey={held ? 'post.done.heldOnly' : 'post.done.heldUntil'}
          values={{ n: format(task.points) }}
          components={{ b: <b className="text-fg" /> }}
        />
      </p>
      {held && <p className={stateText}>{t('post.done.heldNote')}</p>}
      <p className={stateText}>{t('post.done.next')}</p>
      <Link to={`/tasks/${task.ulid}`} className={stateButton}>
        {t('post.done.see')}
      </Link>
      <Link to="/" className={stateOutline}>
        {t('post.done.browse')}
      </Link>
    </StateBlock>
  );
}
