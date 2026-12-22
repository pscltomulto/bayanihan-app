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
});
