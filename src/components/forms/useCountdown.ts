import { useEffect, useState } from 'react';

// One refusal or one sent code: a new object restarts the countdown even when the wait is the same.
export type Deadline = { until: number; seconds: number; at: number };

export function deadlineIn(seconds: number, from?: number): Deadline {
  const at = Date.now();
  return { until: (from ?? at) + seconds * 1000, seconds, at };
}

export function formatCountdown(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function left(deadline: Deadline | null, now: number) {
  return deadline ? Math.max(0, Math.ceil((deadline.until - now) / 1000)) : 0;
}

export function useCountdown(deadline: Deadline | null) {
  const [state, setState] = useState(() => ({ deadline, now: deadline?.at ?? 0 }));
  if (state.deadline !== deadline) setState({ deadline, now: deadline?.at ?? 0 });

  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setState((current) => (current.deadline === deadline ? { deadline, now } : current));
      if (left(deadline, now) === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  return left(deadline, state.deadline === deadline ? state.now : (deadline?.at ?? 0));
}
