import { useEffect, useRef, useState, type RefObject } from 'react';

export const canObserve = () => typeof IntersectionObserver !== 'undefined';

// Calls onVisible when the element comes within `margin` of the viewport, and again whenever
// `watch` changes while it is still there (an observer only reports changes after its first report).
export function useInView<T extends Element>(
  onVisible: () => void,
  {
    margin = '200px',
    enabled = true,
    watch,
  }: { margin?: string; enabled?: boolean; watch?: unknown } = {},
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const callback = useRef(onVisible);
  useEffect(() => {
    callback.current = onVisible;
  });
  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled || !canObserve()) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callback.current();
      },
      { rootMargin: margin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled, margin, watch]);
  return ref;
}

// True once the element has come near the viewport; stays true.
export function useSeen<T extends Element>(margin = '100px') {
  const [seen, setSeen] = useState(() => !canObserve());
  const ref = useInView<T>(() => setSeen(true), { margin, enabled: !seen });
  return [ref, seen] as const;
}
