import { useEffect, useState } from 'react';

export function formatCountdown(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function useCountdown(seconds: number | null) {
  const [state, setState] = useState({ from: seconds, left: seconds ?? 0 });
  if (state.from !== seconds) setState({ from: seconds, left: seconds ?? 0 });

  useEffect(() => {
    if (!seconds || seconds <= 0) return;
    const end = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setState((current) => (current.left === left ? current : { ...current, left }));
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [seconds]);

  return state.from === seconds ? state.left : (seconds ?? 0);
}
