import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

export function useScreen(title: string) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { pathname } = useLocation();
  const firstPath = useRef(pathname);

  useEffect(() => {
    document.title = `${title} · Bayanihan`;
  }, [title]);

  useEffect(() => {
    if (pathname !== firstPath.current) {
      firstPath.current = '';
      headingRef.current?.focus();
    }
  }, [pathname]);

  return headingRef;
}
