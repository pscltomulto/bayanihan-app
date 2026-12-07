import { useEffect, useRef, useState, type TouchEvent } from 'react';

// The indicator follows the finger at half speed; 80 px of travel asks for new tasks.
const trigger = 40;

// A downward drag from the very top of the page asks for the first page again (u2 §1 "Pull to refresh").
export function usePullToRefresh(onRefresh: () => void, enabled: boolean) {
  const start = useRef<number | null>(null);
  const [distance, setDistance] = useState(0);

  // The browser's own pull to refresh would reload the whole app on the same gesture.
  useEffect(() => {
    const root = document.documentElement.style;
    root.overscrollBehaviorY = 'contain';
    return () => {
      root.overscrollBehaviorY = '';
    };
  }, []);

  const handlers = {
    onTouchStart: (event: TouchEvent) => {
      start.current = enabled && window.scrollY <= 0 ? (event.touches[0]?.clientY ?? null) : null;
    },
    onTouchMove: (event: TouchEvent) => {
      if (start.current === null) return;
      const moved = (event.touches[0]?.clientY ?? start.current) - start.current;
      setDistance(moved > 0 ? moved / 2 : 0);
    },
    onTouchEnd: () => {
      if (start.current !== null && distance >= trigger) onRefresh();
      start.current = null;
      setDistance(0);
    },
  };
  return { handlers, distance };
}
