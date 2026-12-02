import { createContext, useContext, useEffect, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router';

export function useScreenTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Bayanihan`;
  }, [title]);
}

// The app's first screen keeps focus where the browser put it; every later one, in any layout and
// including a return to the first, gets focus on its title. Held above the layouts so a move between them counts.
export type FirstScreenState = { key: string | null; moved: boolean };
export const FirstScreen = createContext<RefObject<FirstScreenState> | null>(null);

export function useFocusHeadingOnNavigation(container: RefObject<HTMLElement | null>) {
  const { key } = useLocation();
  const shared = useContext(FirstScreen);
  const own = useRef<FirstScreenState>({ key: null, moved: false });
  const first = shared ?? own;

  useEffect(() => {
    const state = first.current;
    if (state.key === null) {
      state.key = key;
      return;
    }
    if (state.key === key && !state.moved) return;
    state.moved = true;
    container.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [key, container, first]);
}
