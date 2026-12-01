import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from './FormAlert';
import { formatCountdown } from './useCountdown';

export function RetryNotice({
  seconds,
  startedWith,
  done,
  className,
  children,
}: {
  seconds: number;
  startedWith: number;
  done?: string;
  className?: string;
  children: (time: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  const announcement = useMemo(
    () => children(formatCountdown(startedWith)),
    // The start is announced once per refusal, not on every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startedWith],
  );

  return (
    <>
      <p data-testid="retry-live" aria-live="polite" className="sr-only">
        {seconds > 0 ? announcement : startedWith > 0 ? (done ?? t('retry.done')) : null}
      </p>
      {seconds > 0 && (
        <Alert tone="warn" className={className}>
          <span data-countdown aria-hidden="true">
            {children(<span className="tabular-nums">{formatCountdown(seconds)}</span>)}
          </span>
        </Alert>
      )}
    </>
  );
}
