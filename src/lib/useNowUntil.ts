import { useEffect, useState } from 'react';

// Longest delay setTimeout honours; a later boundary is re-armed when this one fires.
const maxDelay = 2_147_483_647;

// The current time, refreshed each time the clock passes one of `moments`, so a screen that depends
// on a moment (a lock, a cooldown, a no-start time) changes when it comes, not on the next render.
export function useNowUntil(...moments: (number | null | undefined)[]) {
  const [now, setNow] = useState(() => Date.now());
  const next = Math.min(...moments.map((at) => (at && at > now ? at : Infinity)));
  useEffect(() => {
    if (next === Infinity) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(next - now + 50, maxDelay));
    return () => clearTimeout(timer);
  }, [next, now]);
  return now;
}
