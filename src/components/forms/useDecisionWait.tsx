import { useMemo, useState } from 'react';
import { Trans } from 'react-i18next';
import type { ApiError } from '@/api/errors';
import { RetryNotice } from './RetryNotice';
import { deadlineIn, useCountdown } from './useCountdown';

export function useDecisionWait(
  copy: 'applicants.tooMany' | 'work.tooMany' = 'applicants.tooMany',
) {
  const [refused, setRefused] = useState<ApiError | null>(null);
  const until = useMemo(() => (refused ? deadlineIn(refused.retryAfter ?? 60) : null), [refused]);
  const wait = useCountdown(until);
  const notice = (
    <RetryNotice seconds={wait} deadline={until} className="mt-3">
      {(left) => <Trans i18nKey={copy} components={{ time: <>{left}</> }} />}
    </RetryNotice>
  );
  return { wait, notice, refuse: setRefused };
}
