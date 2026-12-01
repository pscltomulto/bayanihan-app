import { useEffect, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router';

export function useScreenTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Bayanihan`;
  }, [title]);
}

export function useFocusHeadingOnNavigation(container: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  const firstPath = useRef<string | null>(pathname);

  useEffect(() => {
    if (pathname === firstPath.current) return;
    firstPath.current = null;
    container.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [pathname, container]);
}
