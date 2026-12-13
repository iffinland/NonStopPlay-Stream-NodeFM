// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from '../audio';
import {
  getNowUtcMs,
  setNowUtcMsProviderForTests,
  syncClockWithNode,
} from '../features/radio/timeline/clock';

const NOW = Date.parse('2026-12-14T12:00:00.000Z');

describe('clock correction (U-08)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    setNowUtcMsProviderForTests(null);
  });
  afterEach(() => {
    setNowUtcMsProviderForTests(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('follows the node when the device clock is wrong', async () => {
    await syncClockWithNode(async () => NOW + 300_000);
    expect(getNowUtcMs()).toBe(NOW + 300_000);
    // The person corrected the device clock.
    vi.setSystemTime(NOW + 300_000);
    await syncClockWithNode(async () => NOW + 300_000);
    expect(getNowUtcMs()).toBe(NOW + 300_000);
  });

  it('leaves small differences alone', async () => {
    await syncClockWithNode(async () => NOW + 4_000);
    expect(getNowUtcMs()).toBe(NOW);
  });

  it('does not jump between two nearly equal corrections', async () => {
    await syncClockWithNode(async () => NOW + 60_000);
    await syncClockWithNode(async () => NOW + 60_400);
    expect(getNowUtcMs()).toBe(NOW + 60_000);
  });

  it('keeps the device clock without a usable or quick answer', async () => {
    await syncClockWithNode(async () => Number('<html>'));
    await syncClockWithNode(async () => Promise.reject(new Error('offline')));
    await syncClockWithNode(async () => {
      vi.setSystemTime(NOW + 4_000);
      return NOW + 90_000;
    });
    expect(getNowUtcMs()).toBe(NOW + 4_000);
  });

  it('reads the time from the node that serves the app', async () => {
    const fetchMock = vi.fn(async () => new Response(String(NOW + 60_000)));
    vi.stubGlobal('fetch', fetchMock);
    await syncClockWithNode();
    expect(fetchMock).toHaveBeenCalledWith('/utils/timestamp');
    expect(getNowUtcMs()).toBe(NOW + 60_000);
  });
});

describe('remembered volume (U-07)', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts the next visit with the same volume, never silent', () => {
    createAudioEngine().setVolume(0.35);
    const next = createAudioEngine();
    expect(next.getState().volume).toBe(0.35);
    next.setVolume(0);
    expect(createAudioEngine().getState()).toMatchObject({ volume: 0.35, muted: false });
  });

  it('ignores a damaged value', () => {
    window.localStorage.setItem('nodefm.volume', 'loud');
    expect(createAudioEngine().getState().volume).toBe(0.8);
  });
});
