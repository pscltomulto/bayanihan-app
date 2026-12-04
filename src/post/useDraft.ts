import { useCallback, useEffect, useRef, useState } from 'react';
import { discardDraft, emptyDraft, hasContent, loadDraft, saveDraft, type Draft } from './draft';

export type DraftState = {
  draft: Draft;
  // A draft found on opening, waiting for Continue or Start a new task.
  waiting: Draft | null;
  loaded: boolean;
  saved: boolean;
};

// Holds the form in memory and writes it to the phone 500 ms after the last change.
export function useDraft(user: string) {
  const [state, setState] = useState<DraftState>(() => ({
    draft: emptyDraft(user),
    waiting: null,
    loaded: false,
    saved: false,
  }));
  const latest = useRef(state.draft);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let live = true;
    void loadDraft(user)
      .catch(() => undefined)
      .then((found) => {
        if (!live) return;
        setState((current) => ({
          ...current,
          loaded: true,
          waiting: found && hasContent(found) ? found : null,
        }));
      });
    return () => {
      live = false;
    };
  }, [user]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!hasContent(latest.current)) return;
    await saveDraft(latest.current).catch(() => undefined);
    setState((current) => ({ ...current, saved: true }));
  }, []);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        if (hasContent(latest.current)) void saveDraft(latest.current).catch(() => undefined);
      }
    },
    [],
  );

  const update = useCallback(
    (patch: Partial<Draft>) => {
      latest.current = { ...latest.current, ...patch };
      setState((current) => ({ ...current, draft: latest.current, saved: false }));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 500);
    },
    [flush],
  );

  const resume = useCallback(() => {
    setState((current) => {
      if (!current.waiting) return current;
      latest.current = current.waiting;
      return { ...current, draft: current.waiting, waiting: null, saved: true };
    });
  }, []);

  const discard = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    await discardDraft(user).catch(() => undefined);
    latest.current = emptyDraft(user);
    setState((current) => ({ ...current, draft: latest.current, waiting: null, saved: false }));
  }, [user]);

  return { ...state, update, flush, resume, discard };
}
