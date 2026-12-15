import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useNowUntil } from './useNowUntil';

afterEach(() => vi.useRealTimers());

test('moves past the boundary when the clock reaches it, and not before', () => {
  vi.useFakeTimers({ now: 1_000_000 });
  const at = 1_000_000 + 90_000;
  const { result } = renderHook(() => useNowUntil(at));
  expect(result.current < at).toBe(true);
  act(() => {
    vi.advanceTimersByTime(89_000);
  });
  expect(result.current < at).toBe(true);
  act(() => {
    vi.advanceTimersByTime(2_000);
  });
  expect(result.current >= at).toBe(true);
});

test('without a boundary it stays put', () => {
  vi.useFakeTimers({ now: 5_000 });
  const { result } = renderHook(() => useNowUntil(null));
  act(() => {
    vi.advanceTimersByTime(600_000);
  });
  expect(result.current).toBe(5_000);
});

test('with several moments it moves at each one in turn', () => {
  vi.useFakeTimers({ now: 0 });
  const { result } = renderHook(() => useNowUntil(30_000, null, 10_000));
  act(() => {
    vi.advanceTimersByTime(10_100);
  });
  expect(result.current >= 10_000 && result.current < 30_000).toBe(true);
  act(() => {
    vi.advanceTimersByTime(20_000);
  });
  expect(result.current >= 30_000).toBe(true);
});
