import { describe, expect, test } from 'vitest';
import { errorStreak, pollAfterError } from './queries';

describe('a status page asking again after errors', () => {
  test('error, error, success, error: the wait starts over at 30 s', () => {
    const streak = errorStreak();
    const failed = new Error('offline');
    const waits = [
      { error: failed, errorUpdateCount: 1 },
      { error: failed, errorUpdateCount: 2 },
      { error: null, errorUpdateCount: 2 },
      { error: failed, errorUpdateCount: 3 },
    ].map((state) => {
      const errors = streak(state);
      return state.error ? pollAfterError(state.error, errors) : null;
    });
    expect(waits).toEqual([30_000, 60_000, null, 30_000]);
  });

  test('opened again over a cache that already counted errors, the first new error waits 30 s', () => {
    const streak = errorStreak(4);
    const failed = new Error('offline');
    expect(pollAfterError(failed, streak({ error: failed, errorUpdateCount: 5 }))).toBe(30_000);
    expect(pollAfterError(failed, streak({ error: failed, errorUpdateCount: 6 }))).toBe(60_000);
  });
});
