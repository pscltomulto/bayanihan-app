import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ApiError } from '@/api/errors';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import {
  openAttempt,
  retryAttempt,
  startAttempt,
  type MoneyAttempt,
  type MoneyKind,
  type SendResult,
} from './attempts';

type Bodies = {
  cash_in: MoneyAttempt<'cash_in'>['body'];
  cash_out: MoneyAttempt<'cash_out'>['body'];
};

export type Problem =
  | { kind: 'unconfirmed'; error: unknown }
  | { kind: 'throttled'; error: ApiError }
  | { kind: 'refused'; error: ApiError }
  | { kind: 'conflict' }
  | { kind: 'unsaved' };

// One money form's attempt: a stored attempt is picked up on open, and nothing is sent unless asked.
export function useMoneySend<K extends MoneyKind>(account: string | undefined, kind: K) {
  const client = useQueryClient();
  const [attempt, setAttempt] = useState<MoneyAttempt<K> | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [shownFor, setShownFor] = useState(account);
  const current = useRef(account);
  // The account whose send is out; another account's press is never held up by it.
  const inFlight = useRef<string | null>(null);

  // Another tab can switch the account under an open form; nothing of the old account may stay usable.
  if (shownFor !== account) {
    setShownFor(account);
    setAttempt(null);
    setProblem(null);
    setLoaded(false);
    setSending(false);
  }

  useEffect(() => {
    current.current = account;
  }, [account]);

  useEffect(() => {
    if (!account) return;
    let live = true;
    void openAttempt(account, kind).then((found) => {
      if (!live) return;
      if (found) {
        setAttempt(found);
        setProblem({ kind: 'unconfirmed', error: null });
      }
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [account, kind]);

  const throttled = problem?.kind === 'throttled' ? problem.error : null;
  const until = useMemo(
    () => (throttled ? deadlineIn(throttled.retryAfter ?? 60) : null),
    [throttled],
  );
  const wait = useCountdown(until);

  async function send(sentFor: string, request: Promise<SendResult<K>>) {
    inFlight.current = sentFor;
    setSending(true);
    try {
      const result = await request;
      return sentFor === current.current ? settle(result) : null;
    } finally {
      if (inFlight.current === sentFor) inFlight.current = null;
    }
  }

  function settle(result: SendResult<K>) {
    setSending(false);
    switch (result.outcome) {
      case 'done':
        setAttempt(null);
        setProblem(null);
        void client.invalidateQueries({ queryKey: ['wallet'] });
        return result.data;
      case 'unconfirmed':
        setAttempt(result.attempt);
        setProblem({ kind: 'unconfirmed', error: result.error });
        return null;
      case 'throttled':
        setAttempt(result.attempt);
        setProblem({ kind: 'throttled', error: result.error });
        return null;
      case 'conflict':
        setAttempt(null);
        setProblem({ kind: 'conflict' });
        void client.invalidateQueries({ queryKey: ['wallet'] });
        return null;
      case 'refused':
        setAttempt(null);
        setProblem({ kind: 'refused', error: result.error });
        void client.invalidateQueries({ queryKey: ['wallet'], exact: true });
        return null;
      case 'unsaved':
        setProblem({ kind: 'unsaved' });
        return null;
    }
  }

  return {
    loaded: loaded || !account,
    attempt,
    problem,
    sending,
    wait,
    clearProblem: () => setProblem(null),
    start(body: Bodies[K], options: { forTask?: boolean } = {}) {
      if (!account || inFlight.current === account) return Promise.resolve(null);
      setProblem(null);
      return send(account, startAttempt(account, kind, body, options));
    },
    again() {
      if (!attempt || attempt.account !== account || inFlight.current === account) {
        return Promise.resolve(null);
      }
      return send(account, retryAttempt(attempt));
    },
  };
}
