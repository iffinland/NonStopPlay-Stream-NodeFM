// @vitest-environment jsdom

/* ============================================================
 * NodeFM Station — Live Radio Reliability
 *
 * Seek policy while loading (N-02), recovery from media errors (N-04),
 * automatic retry (U-02) and the visible preparation state (U-03).
 * ============================================================ */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { AudioProvider } from '../audio/AudioProvider';
import { createAudioEngine } from '../audio';
import type { Track } from '../types/domain';
import type { UseRadioTimelineResult } from '../features/radio/hooks/useRadioTimeline';
import { RETRY_BACKOFF_MS, retryBackoffMs, useBackoffRetry } from '../hooks/useBackoffRetry';
import { shouldResyncLive } from '../features/radio/player/liveResync';
import { livePreparationLabel } from '../features/radio/player/livePreparationLabel';

let timeline: UseRadioTimelineResult;
vi.mock('../features/radio/hooks/useRadioTimeline', () => ({
  useRadioTimeline: () => timeline,
}));

type ResolveOptions = {
  onProgress: (progress: {
    status: string;
    localChunkCount?: number;
    totalChunkCount?: number;
  }) => void;
};
const resolveTrackPlayback =
  vi.fn<(track: Track, options: ResolveOptions) => Promise<{ audioUrl: string }>>();
vi.mock('../features/radio/player/resolveTrackPlayback', () => ({
  resolveTrackPlayback: (track: Track, options: ResolveOptions) =>
    resolveTrackPlayback(track, options),
  resolveTrackCoverUrl: async () => undefined,
}));

vi.mock('../features/radio/player/backgroundAudio', () => ({
  isQdnBackgroundAudioSupported: async () => false,
  startLiveBackgroundAudio: async () => undefined,
  controlQdnBackgroundAudio: async () => undefined,
  getQdnBackgroundAudioStatus: async () => null,
}));

import {
  useLiveRadioPlayer,
  type LiveRadioPlayer,
} from '../features/radio/player/useLiveRadioPlayer';

const START = Date.parse('2026-03-10T12:00:00.000Z');
const TRACK_START = START - 60_000;
const TRACK_END = START + 540_000;

const track = {
  trackId: 'track-1',
  ownerAddress: 'Q-owner',
  title: 'Track 1',
  audio: { service: 'AUDIO', name: 'Station', identifier: 'track-1-audio' },
  durationMs: 600_000,
  source: 'qdn-existing',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as Track;

const candidates = [
  {
    trackId: 'track-1',
    durationMs: 600_000,
    metadata: track,
    trackIndex: 0,
    trackStartUtcMs: TRACK_START,
    trackEndUtcMs: TRACK_END,
  },
];

function timelineNow(): UseRadioTimelineResult {
  const nowUtcMs = Date.now();
  return {
    nowUtcMs,
    currentTrack: track,
    liveState: {
      mode: 'default-rotation',
      trackId: 'track-1',
      offsetMs: nowUtcMs - TRACK_START,
      sourceStartUtcMs: TRACK_START,
      trackIndex: 0,
      trackStartUtcMs: TRACK_START,
      trackEndUtcMs: TRACK_END,
      nextTransitionUtcMs: TRACK_END,
    },
    playbackCandidates: candidates,
    backgroundUpcoming: [],
  } as unknown as UseRadioTimelineResult;
}

class FakeAudio extends EventTarget {
  static last: FakeAudio;
  volume = 1;
  preload = '';
  src = '';
  paused = true;
  seeking = false;
  readyState = 0;
  bufferedEnd = 0;
  seeks: number[] = [];
  private time = 0;

  constructor() {
    super();
    FakeAudio.last = this;
  }
  get currentTime() {
    return this.time;
  }
  set currentTime(value: number) {
    this.time = value;
    this.seeks.push(value);
  }
  get buffered() {
    return { length: 1, start: () => 0, end: () => this.bufferedEnd };
  }
  load() {}
  removeAttribute() {}
  play() {
    this.paused = false;
    this.emit('play');
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.emit('pause');
  }
  emit(type: string) {
    this.dispatchEvent(new Event(type));
  }
}

let player: LiveRadioPlayer;
function Harness() {
  player = useLiveRadioPlayer();
  return null;
}
const app = () => (
  <AudioProvider>
    <Harness />
  </AudioProvider>
);

async function flush() {
  await act(async () => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
  });
}

async function advance(view: ReturnType<typeof render>, seconds: number) {
  for (let second = 0; second < seconds; second += 1) {
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    timeline = timelineNow();
    view.rerender(app());
    await flush();
  }
}

describe('live radio reliability', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: START });
    vi.stubGlobal('Audio', FakeAudio);
    createAudioEngine();
    resolveTrackPlayback.mockReset();
    resolveTrackPlayback.mockResolvedValue({ audioUrl: 'http://node/track-1' });
    timeline = timelineNow();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('never seeks while the live track is still loading or buffering (N-02)', async () => {
    const view = render(app());
    await flush();
    const media = FakeAudio.last;

    await advance(view, 40);
    expect(media.seeks).toEqual([]);

    // Metadata arrives late: exactly one seek, to the current live position.
    act(() => media.emit('loadedmetadata'));
    expect(media.seeks).toEqual([100]);

    await advance(view, 40);
    expect(media.seeks).toHaveLength(1);
    expect(player.playerState.playbackState).toBe('buffering');
  });

  it('corrects buffered drift while playing', async () => {
    const view = render(app());
    await flush();
    const media = FakeAudio.last;
    act(() => media.emit('loadedmetadata'));
    media.readyState = 4;
    media.bufferedEnd = 600;
    act(() => media.emit('playing'));

    await advance(view, 6);
    expect(media.seeks.length).toBeGreaterThan(1);
  });

  it('reloads the live track by itself after a media error (N-04)', async () => {
    const view = render(app());
    await flush();
    act(() => FakeAudio.last.emit('playing'));

    act(() => FakeAudio.last.emit('error'));
    expect(player.playbackError).toMatch(/interrupted/);

    await advance(view, 11);
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(2);
    expect(player.playbackError).toBeNull();
    expect(FakeAudio.last.paused).toBe(false);
  });

  it('resolves the track again at once when Play is pressed after an error', async () => {
    render(app());
    await flush();
    act(() => FakeAudio.last.emit('error'));
    act(() => player.togglePlayPause());
    await flush();
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(2);
  });

  it('exposes download progress and clears it when the track is loaded (U-03)', async () => {
    let finish!: (value: { audioUrl: string }) => void;
    let report!: ResolveOptions['onProgress'];
    resolveTrackPlayback.mockImplementation((_track, options) => {
      report = options.onProgress;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    render(app());
    await flush();
    expect(player.preparation).toEqual({});

    act(() => report({ status: 'DOWNLOADING', localChunkCount: 8, totalChunkCount: 10 }));
    expect(livePreparationLabel(player.preparation!)).toBe('Downloading the live track… 80%');

    finish({ audioUrl: 'http://node/track-1' });
    await flush();
    expect(player.preparation).toBeNull();
  });
});

describe('live resync policy', () => {
  const base = {
    expectedSec: 100,
    actualSec: 100,
    targetBuffered: false,
    msSinceUnbufferedResync: 1e9,
  };
  it.each([
    [{ actualSec: 98, targetBuffered: true }, false],
    [{ actualSec: 95, targetBuffered: true }, true],
    [{ actualSec: 80 }, false],
    [{ actualSec: 60 }, true],
    [{ actualSec: 60, msSinceUnbufferedResync: 10_000 }, false],
  ])('%o -> %s', (input, expected) => {
    expect(shouldResyncLive({ ...base, ...input })).toBe(expected);
  });
});

describe('automatic read retry (U-02)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function Retry(props: { failed: boolean; succeeded: boolean; retry: () => void }) {
    useBackoffRetry(props.failed, props.succeeded, props.retry);
    return null;
  }
  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it('repeats with growing delays, stops on success and starts over afterwards', () => {
    const retry = vi.fn();
    const view = render(<Retry failed succeeded={false} retry={retry} />);

    tick(4_999);
    expect(retry).toHaveBeenCalledTimes(0);
    tick(1);
    expect(retry).toHaveBeenCalledTimes(1);
    tick(14_999);
    expect(retry).toHaveBeenCalledTimes(1);
    tick(1);
    expect(retry).toHaveBeenCalledTimes(2);

    view.rerender(<Retry failed={false} succeeded retry={retry} />);
    tick(120_000);
    expect(retry).toHaveBeenCalledTimes(2);

    view.rerender(<Retry failed succeeded={false} retry={retry} />);
    tick(5_000);
    expect(retry).toHaveBeenCalledTimes(3);
    expect(retryBackoffMs(99)).toBe(RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1]);
  });
});
