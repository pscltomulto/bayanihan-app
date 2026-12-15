import { useEffect, useState } from 'react';

// Longest delay setTimeout honours; a later boundary is re-armed when this one fires.
const maxDelay = 2_147_483_647;

// The current time, refreshed when the clock passes `at`, so a screen that depends on one moment
// (a lock, a cooldown, a no-start time) changes when it comes rather than on the next render.
export function useNowUntil(at: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null || at <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(at - now + 50, maxDelay));
    return () => clearTimeout(timer);
  }, [at, now]);
  return now;
}
