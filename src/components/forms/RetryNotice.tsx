import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from './FormAlert';
import { formatCountdown, type Deadline } from './useCountdown';

export function RetryNotice({
  seconds,
  deadline,
  done,
  className,
  children,
}: {
  seconds: number;
  deadline: Deadline | null;
  done?: string;
  className?: string;
  children: (time: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  // The region is emptied for a moment on each refusal, so the same words are announced again.
  const [heard, setHeard] = useState<Deadline | null>(null);
  useEffect(() => {
    if (!deadline) return;
    const timer = setTimeout(() => setHeard(deadline), 100);
    return () => clearTimeout(timer);
  }, [deadline]);

  const current = heard !== null && heard === deadline;
  return (
    <>
      <p data-testid="retry-live" aria-live="polite" className="sr-only">
        {!current
          ? null
          : seconds > 0
            ? children(formatCountdown(deadline.seconds))
            : (done ?? t('retry.done'))}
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
