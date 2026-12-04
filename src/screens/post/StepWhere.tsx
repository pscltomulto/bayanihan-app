import {
  CircleAlert,
  LoaderCircle,
  LocateFixed,
  MapPinOff,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import type { Draft, Spot } from '@/post/draft';
import { rules } from '@/post/rules';
import { LocateError } from '@/tasks/feed';
import { field } from './StepWhat';

// From the posting answer: OUTSIDE_SERVICE_AREA brings the poster back here.
export type WhereErrors = Partial<{ spot: 'outside' }>;

type Failure = 'blocked' | 'off' | 'timeout';

const hint = 'm-0 mt-1 text-[0.8125rem] text-muted';
const outline =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-line-strong bg-card px-4 text-[0.9375rem] font-bold text-fg';

function findSpot(): Promise<Spot> {
  return new Promise((resolve, reject: (reason: LocateError) => void) => {
    if (!('geolocation' in navigator)) {
      reject(new LocateError('off'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: Math.round(coords.accuracy),
          at: Date.now(),
        }),
      (error) =>
        reject(
          new LocateError(error.code === 1 ? 'blocked' : error.code === 3 ? 'timeout' : 'off'),
        ),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

function Privacy() {
  return (
    <p className="m-0 mt-4 flex gap-2 rounded-control bg-soft px-3 py-2.5 text-[0.8125rem] leading-[1.45]">
      <ShieldCheck size={18} aria-hidden="true" className="mt-px flex-none text-pri-ink" />
      <span>
        <Trans i18nKey="post.where.privacy" components={{ b: <b /> }} />
      </span>
    </p>
  );
}

function Problem({
  icon,
  title,
  titleRef,
  children,
  onRetry,
  onLater,
}: {
  icon: ReactNode;
  title: string;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
  onRetry: () => void;
  onLater: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="mt-4 rounded-card border border-line bg-card px-4 py-4">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex-none text-bad-ink">{icon}</span>
        <div className="min-w-0">
          <h3
            ref={titleRef}
            tabIndex={-1}
            className="m-0 text-[1.0625rem] font-bold focus:outline-none"
          >
            {title}
          </h3>
          {children}
        </div>
      </div>
      <button type="button" onClick={onRetry} className={cn(primaryButton, 'mt-4')}>
        {t('post.where.tryAgain')}
      </button>
      <button type="button" onClick={onLater} className={cn(outline, 'mt-2')}>
        {t('post.where.later')}
      </button>
    </div>
  );
}

export function StepWhere({
  draft,
  errors = {},
  onChange,
  onNext,
  onLater,
}: {
  draft: Draft;
  errors?: WhereErrors;
  onChange: (patch: Partial<Draft>) => void;
  onNext: () => void;
  onLater: () => void;
}) {
  const { t } = useTranslation();
  const [finding, setFinding] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [needSpot, setNeedSpot] = useState(false);
  // Read once per visit: a spot found in this visit is newer than it, so it reads "just now".
  const [openedAt] = useState(() => Date.now());
  const useRefButton = useRef<HTMLButtonElement | null>(null);
  const resultRef = useRef<HTMLHeadingElement | null>(null);
  const [answers, setAnswers] = useState(0);
  const spot = draft.spot;

  useEffect(() => {
    if (answers > 0) resultRef.current?.focus();
  }, [answers]);

  const ask = async () => {
    setFinding(true);
    setFailure(null);
    setNeedSpot(false);
    try {
      onChange({ spot: await findSpot() });
    } catch (error) {
      if (!(error instanceof LocateError)) throw error;
      setFailure(error.reason === 'unsupported' ? 'off' : error.reason);
    } finally {
      setFinding(false);
      setAnswers((n) => n + 1);
    }
  };

  const rough = !!spot && spot.accuracy > rules.accuracyGood;
  const when = spot
    ? openedAt - spot.at < 120_000
      ? t('post.where.justNow')
      : t('post.where.foundAt', { time: clock(spot.at) })
    : '';

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!spot) {
          setNeedSpot(true);
          useRefButton.current?.focus();
          return;
        }
        onNext();
      }}
    >
      <h2 className="m-0 text-section">{t('post.where.heading')}</h2>

      {errors.spot === 'outside' && (
        <p
          role="alert"
          className="m-0 mt-3 flex gap-2 rounded-control bg-bad-soft px-3 py-2.5 text-[0.875rem] text-bad-ink"
        >
          <CircleAlert size={18} aria-hidden="true" className="mt-px flex-none" />
          <span>
            <Trans i18nKey="post.where.outside" components={{ b: <b /> }} />
          </span>
        </p>
      )}

      <p role="status" className="sr-only">
        {finding ? t('post.where.finding') : ''}
      </p>

      {finding ? (
        <div className="mt-4 rounded-card border border-line bg-card px-4 py-4">
          <div className="flex items-start gap-2.5">
            <LoaderCircle
              size={22}
              aria-hidden="true"
              className="mt-0.5 flex-none animate-spin text-pri-ink"
            />
            <div>
              <h3 className="m-0 text-[1.0625rem] font-bold">{t('post.where.findingTitle')}</h3>
              <p className={hint}>{t('post.where.findingBody')}</p>
            </div>
          </div>
        </div>
      ) : failure === 'blocked' ? (
        <Problem
          icon={<MapPinOff size={22} aria-hidden="true" />}
          title={t('post.where.blockedTitle')}
          titleRef={resultRef}
          onRetry={() => void ask()}
          onLater={onLater}
        >
          <p className="m-0 mt-1 text-[0.9375rem]">{t('post.where.blockedBody')}</p>
          <ol className="m-0 mt-2 grid gap-1 pl-5 text-[0.9375rem]">
            {(['blocked1', 'blocked2', 'blocked3'] as const).map((key) => (
              <li key={key}>
                <Trans i18nKey={`post.where.${key}`} components={{ b: <b /> }} />
              </li>
            ))}
          </ol>
        </Problem>
      ) : failure ? (
        <Problem
          icon={<MapPinOff size={22} aria-hidden="true" />}
          title={failure === 'off' ? t('post.where.offTitle') : t('post.where.timeoutTitle')}
          titleRef={resultRef}
          onRetry={() => void ask()}
          onLater={onLater}
        >
          <p className="m-0 mt-1 text-[0.9375rem]">
            {failure === 'off' ? t('post.where.offBody') : t('post.where.timeoutBody')}
          </p>
        </Problem>
      ) : spot ? (
        <>
          {rough && (
            <p className="m-0 mt-3 flex gap-2 rounded-control bg-warn-soft px-3 py-2.5 text-[0.875rem] text-warn-ink">
              <TriangleAlert size={18} aria-hidden="true" className="mt-px flex-none" />
              <span>
                <Trans
                  i18nKey="post.where.roughWarning"
                  values={{ m: spot.accuracy }}
                  components={{ b: <b /> }}
                />
              </span>
            </p>
          )}
          <div className="mt-4 flex items-center gap-3 rounded-card border border-line bg-card px-4 py-3">
            <LocateFixed
              size={22}
              aria-hidden="true"
              className={cn('flex-none', rough ? 'text-warn-ink' : 'text-pri-ink')}
            />
            <div className="min-w-0 flex-1">
              <h3
                ref={resultRef}
                tabIndex={-1}
                className="m-0 text-[1.0625rem] font-bold focus:outline-none"
              >
                {rough ? t('post.where.rough') : t('post.where.found')}
              </h3>
              <p className={hint}>{t('post.where.within', { m: spot.accuracy, when })}</p>
            </div>
            <button
              type="button"
              onClick={() => void ask()}
              className="min-h-11 flex-none rounded-control px-2 text-[0.875rem] font-bold text-pri-ink"
            >
              {t('post.where.tryAgain')}
            </button>
          </div>
        </>
      ) : (
        <div className="mt-4">
          <h3 className="m-0 text-[1.0625rem] font-bold">{t('post.where.standTitle')}</h3>
          <p className="m-0 mt-1 text-[0.9375rem]">{t('post.where.standBody')}</p>
          <button
            ref={useRefButton}
            type="button"
            onClick={() => void ask()}
            aria-describedby={needSpot ? 'post-spot-error' : undefined}
            className={cn(primaryButton, 'mt-3 gap-2')}
          >
            <LocateFixed size={20} aria-hidden="true" />
            {t('post.where.use')}
          </button>
          {needSpot && (
            <p
              id="post-spot-error"
              className="m-0 mt-1 text-[0.8125rem] font-semibold text-bad-ink"
            >
              {t('post.where.needSpot')}
            </p>
          )}
        </div>
      )}

      <Privacy />
      {!spot && !finding && !failure && (
        <p className={cn(hint, 'mt-2')}>{t('post.where.notThere')}</p>
      )}

      {spot && !finding && !failure && (
        <>
          <label className="mt-4 block text-[0.875rem] font-semibold" htmlFor="post-landmark">
            <Trans
              i18nKey="post.where.landmark"
              components={{ span: <span className="font-normal text-muted" /> }}
            />
          </label>
          <input
            id="post-landmark"
            value={draft.landmark}
            maxLength={rules.landmarkMax}
            aria-describedby="post-landmark-hint"
            onChange={(event) => onChange({ landmark: event.target.value })}
            className={field}
          />
          <p id="post-landmark-hint" className={hint}>
            {t('post.where.landmarkHint')}
          </p>
          {rough && (
            <p className="m-0 mt-1 text-[0.8125rem] font-semibold text-warn-ink">
              {t('post.where.landmarkRough')}
            </p>
          )}
          <label className="mt-3 block text-[0.875rem] font-semibold" htmlFor="post-address">
            <Trans
              i18nKey="post.where.address"
              components={{ span: <span className="font-normal text-muted" /> }}
            />
          </label>
          <input
            id="post-address"
            value={draft.address}
            maxLength={rules.addressMax}
            aria-describedby="post-address-hint"
            onChange={(event) => onChange({ address: event.target.value })}
            className={field}
          />
          <p id="post-address-hint" className={hint}>
            {t('post.where.addressHint')}
          </p>
        </>
      )}

      {!finding && !failure && (
        <button type="submit" className={primaryButton}>
          {rough ? t('post.where.useAnyway') : t('post.where.next')}
        </button>
      )}
    </form>
  );
}
