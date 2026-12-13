// @vitest-environment jsdom

/* ============================================================
 * NodeFM Station — Live Player Retry and Effect Stability (B-07)
 *
 * With stable playback candidates, the live player's effects run only
 * on real transitions, and the 5 s retry poller survives long enough to
 * retry a failed live resolution exactly once after its delay.
 * ============================================================ */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { AudioProvider } from '../audio/AudioProvider';
import { createAudioEngine } from '../audio';
import type { Track } from '../types/domain';
import type { UseRadioTimelineResult } from '../features/radio/hooks/useRadioTimeline';
import type { LivePlaybackCandidate } from '../features/radio/player/livePlaybackFallback';

let timeline: UseRadioTimelineResult;

vi.mock('../features/radio/hooks/useRadioTimeline', () => ({
  useRadioTimeline: () => timeline,
}));

const resolveTrackPlayback = vi.fn();
vi.mock('../features/radio/player/resolveTrackPlayback', () => ({
  resolveTrackPlayback: (track: Track) => resolveTrackPlayback(track),
  resolveTrackCoverUrl: async () => undefined,
}));

vi.mock('../features/radio/player/backgroundAudio', () => ({
  isQdnBackgroundAudioSupported: async () => false,
  startLiveBackgroundAudio: async () => undefined,
  controlQdnBackgroundAudio: async () => undefined,
  getQdnBackgroundAudioStatus: async () => null,
}));

import { useLiveRadioPlayer } from '../features/radio/player/useLiveRadioPlayer';

const START = Date.parse('2026-03-10T12:00:00.000Z');

const track: Track = {
  trackId: 'track-1',
  ownerAddress: 'Q-owner',
  title: 'Track 1',
  audio: { service: 'AUDIO', name: 'Station', identifier: 'track-1-audio' },
  durationMs: 600_000,
  source: 'qdn-existing',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as Track;

const candidates: LivePlaybackCandidate[] = [
  {
    trackId: 'track-1',
    durationMs: 600_000,
    metadata: track,
    trackIndex: 0,
    trackStartUtcMs: START - 60_000,
    trackEndUtcMs: START + 540_000,
  },
];

function timelineAt(nowUtcMs: number): UseRadioTimelineResult {
  return {
    displayStation: null,
    stationLoaded: true,
    stationLoading: false,
    stationError: null,
    dataLoaded: true,
    dataLoading: false,
    dataError: null,
    nowUtcMs,
    liveResult: { status: 'ready' } as UseRadioTimelineResult['liveResult'],
    currentTrack: track,
    liveState: {
      mode: 'default-rotation',
      trackId: 'track-1',
      offsetMs: nowUtcMs - (START - 60_000),
      sourceStartUtcMs: START - 60_000,
      trackIndex: 0,
      trackStartUtcMs: START - 60_000,
      trackEndUtcMs: START + 540_000,
      nextTransitionUtcMs: START + 540_000,
    },
    // The same array on every tick, as useRadioTimeline now guarantees.
    playbackCandidates: candidates,
    missingTrackIds: [],
    upcoming: [],
    stationTracks: [],
    backgroundUpcoming: [],
    upcomingResult: { status: 'ready', tracks: [] },
    scheduleEvents: [],
    refreshData: async () => {},
  };
}

function Harness() {
  useLiveRadioPlayer();
  return null;
}

async function flush() {
  await act(async () => {
    for (let index = 0; index < 5; index += 1) await Promise.resolve();
  });
}

describe('live player retry and effect stability (B-07)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: START });
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    createAudioEngine();
    resolveTrackPlayback.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retries a failed live resolution once after the delay, then stays quiet', async () => {
    resolveTrackPlayback
      .mockRejectedValueOnce(new Error('[REQUEST_TIMEOUT] FETCH timed out'))
      .mockResolvedValue({ audioUrl: 'blob:track-1' });
    timeline = timelineAt(START);

    const view = render(
      <AudioProvider>
        <Harness />
      </AudioProvider>,
    );
    await flush();
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(1);

    // Unchanged one-second clock ticks before the retry delay elapses.
    for (let second = 1; second <= 4; second += 1) {
      timeline = timelineAt(START + second * 1_000);
      view.rerender(
        <AudioProvider>
          <Harness />
        </AudioProvider>,
      );
      await act(async () => {
        vi.advanceTimersByTime(1_000);
      });
      await flush();
    }
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(1);

    // The retry poller fires at the 5 s delay.
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    await flush();
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(2);

    // Loaded now: further ticks and poller intervals do not resolve again.
    for (let second = 6; second <= 30; second += 1) {
      timeline = timelineAt(START + second * 1_000);
      view.rerender(
        <AudioProvider>
          <Harness />
        </AudioProvider>,
      );
      await act(async () => {
        vi.advanceTimersByTime(1_000);
      });
      await flush();
    }
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(2);
  });

  it('does not re-run the resolution or poller effects on an unchanged timeline tick', async () => {
    resolveTrackPlayback.mockResolvedValue({ audioUrl: 'blob:track-1' });
    timeline = timelineAt(START);
    const setIntervalSpy = vi.spyOn(window, 'setInterval');

    const view = render(
      <AudioProvider>
        <Harness />
      </AudioProvider>,
    );
    await flush();
    const intervalsAfterMount = setIntervalSpy.mock.calls.length;

    for (let second = 1; second <= 10; second += 1) {
      timeline = timelineAt(START + second * 1_000);
      view.rerender(
        <AudioProvider>
          <Harness />
        </AudioProvider>,
      );
      await act(async () => {
        vi.advanceTimersByTime(1_000);
      });
      await flush();
    }

    expect(setIntervalSpy.mock.calls.length).toBe(intervalsAfterMount);
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(1);
  });
});
