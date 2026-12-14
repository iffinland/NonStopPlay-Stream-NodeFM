// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useNowUtcMs } from '../features/radio/hooks/useNowUtcMs';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('adds a tick right at the next track change', () => {
  vi.useFakeTimers({ now: 1_000_000 });
  const wakeAt = { current: 1_002_300 };
  const { result } = renderHook(() => useNowUtcMs(1_000, wakeAt));
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  advance(2_299);
  expect(result.current).toBe(1_002_000);
  advance(6);
  expect(result.current).toBe(1_002_305);
  advance(695);
  expect(result.current).toBe(1_003_000);
});
