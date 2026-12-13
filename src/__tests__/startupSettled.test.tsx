// @vitest-environment jsdom

/* ============================================================
 * NodeFM Station — Deferred secondary data (P-04)
 * ============================================================ */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

const state = {
  timeline: { dataLoaded: true },
  playing: false,
  preparation: null as object | null,
  filler: null as object | null,
};
vi.mock('../audio', () => ({
  usePlayerStateSelector: (select: (value: { playbackState: string }) => boolean) =>
    select({ playbackState: state.playing ? 'playing' : 'idle' }),
}));
vi.mock('../features/radio/player/radioPlayerContext', () => ({
  useLiveRadioTimelineState: () => state,
}));

import { useStartupSettled } from '../features/radio/player/useStartupSettled';

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(state, { playing: false, preparation: null, filler: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

it('settles with the first live sound, not with a filler', () => {
  const hook = renderHook(() => useStartupSettled());
  expect(hook.result.current).toBe(false);

  Object.assign(state, { playing: true, filler: {} });
  hook.rerender();
  expect(hook.result.current).toBe(false);

  state.filler = null;
  hook.rerender();
  expect(hook.result.current).toBe(true);
});

it('does not count station loading as silence', () => {
  state.timeline.dataLoaded = false;
  const hook = renderHook(() => useStartupSettled());
  tick(30_000);
  expect(hook.result.current).toBe(false);
  state.timeline.dataLoaded = true;
  hook.rerender();
  tick(20_000);
  expect(hook.result.current).toBe(true);
});

it('settles without sound after 20 s, or 60 s while live audio downloads', () => {
  const silent = renderHook(() => useStartupSettled());
  tick(19_999);
  expect(silent.result.current).toBe(false);
  tick(1);
  expect(silent.result.current).toBe(true);
  silent.unmount();

  state.preparation = {};
  const downloading = renderHook(() => useStartupSettled());
  tick(59_999);
  expect(downloading.result.current).toBe(false);
  tick(1);
  expect(downloading.result.current).toBe(true);
});
