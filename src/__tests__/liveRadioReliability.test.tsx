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
import { findFillerTrack } from '../features/radio/player/fillerTrack';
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

const isReady = vi.fn<(id?: string) => boolean>();
const warmed: string[] = [];
vi.mock('../qortium/qdn', () => ({
  isQdnResourceReady: async (ref: { identifier?: string }) => isReady(ref.identifier),
  getQdnResourceStreamUrl: async (ref: { identifier?: string }) => `http://node/${ref.identifier}`,
  ensureQdnResourceReady: async (ref: { identifier?: string }) => {
    warmed.push(String(ref.identifier));
  },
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

const otherTrack = (id: string) =>
  ({
    ...track,
    trackId: id,
    title: `Title ${id}`,
    audio: { service: 'AUDIO', name: 'Station', identifier: `${id}-audio` },
  }) as Track;
const others = ['next-1', 'next-2', 'next-3', 'next-4', 'old-1'].map(otherTrack);

function timelineNow(): UseRadioTimelineResult {
  const nowUtcMs = Date.now();
  return {
    nowUtcMs,
    dataLoaded: true,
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
    stationTracks: [track, ...others],
    upcoming: others
      .slice(0, 4)
      .map((item) => ({ trackId: item.trackId, durationMs: item.durationMs, track: item })),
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
    isReady.mockReset().mockReturnValue(false);
    warmed.length = 0;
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

  it('keeps playing without a reload when only the schedule around the track changed (U-01)', async () => {
    const view = render(app());
    await flush();
    act(() => FakeAudio.last.emit('playing'));
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(1);

    const changed = timelineNow();
    timeline = {
      ...changed,
      liveState: { ...changed.liveState!, nextTransitionUtcMs: START + 120_000 },
      playbackCandidates: [
        ...candidates,
        { ...candidates[0], trackId: 'next-1', metadata: others[0], trackIndex: 1 },
      ],
    };
    view.rerender(app());
    await flush();
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(1);
    expect(FakeAudio.last.paused).toBe(false);
  });

  it('starts a prepared next track at the change without asking the node again', async () => {
    isReady.mockReturnValue(true);
    const view = render(app());
    await flush();
    const first = FakeAudio.last;
    act(() => first.emit('playing'));
    const next = others[0];
    const soon = timelineNow();
    timeline = {
      ...soon,
      upcoming: [
        { ...soon.upcoming[0], expectedStartUtcMs: Date.now() + 20_000 },
        ...soon.upcoming.slice(1),
      ],
    };
    view.rerender(app());
    await flush();
    const second = FakeAudio.last;
    expect(second).not.toBe(first);
    expect(second.src).toBe('http://node/next-1-audio');
    expect(second.paused).toBe(true);
    expect(first.paused).toBe(false);

    const changed = timelineNow();
    timeline = {
      ...changed,
      currentTrack: next,
      liveState: {
        ...changed.liveState!,
        trackId: 'next-1',
        offsetMs: 8,
        trackStartUtcMs: Date.now() - 8,
        trackEndUtcMs: Date.now() + 600_000,
      },
      playbackCandidates: [{ ...candidates[0], trackId: 'next-1', metadata: next }],
    };
    view.rerender(app());
    await flush();
    expect(resolveTrackPlayback).toHaveBeenCalledTimes(1);
    expect(second.paused).toBe(false);
    expect(second.seeks).toEqual([]);
    expect(player.playerState.currentTrack?.trackId).toBe('next-1');
    await act(async () => void vi.advanceTimersByTime(2_500));
    expect(first.paused).toBe(true);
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

describe('filler and preparation of the next tracks (stage 2)', () => {
  let finishLive!: (value: { audioUrl: string }) => void;

  beforeEach(() => {
    vi.useFakeTimers({ now: START });
    vi.stubGlobal('Audio', FakeAudio);
    createAudioEngine();
    isReady.mockReset().mockReturnValue(false);
    warmed.length = 0;
    resolveTrackPlayback.mockReset().mockImplementation(
      () =>
        new Promise((resolve) => {
          finishLive = resolve;
        }),
    );
    timeline = timelineNow();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('plays a ready track while live downloads, then joins live at the right position', async () => {
    isReady.mockImplementation((id) => id === 'old-1-audio');
    const view = render(app());
    await flush();
    await advance(view, 3);
    expect(player.filler).toBeNull();

    await advance(view, 2);
    const media = FakeAudio.last;
    expect(player.filler?.trackId).toBe('old-1');
    expect(media.src).toBe('http://node/old-1-audio');
    expect(media.paused).toBe(false);
    act(() => media.emit('playing'));
    // The live download has the connection for itself.
    expect(warmed).toEqual([]);

    await advance(view, 15);
    finishLive({ audioUrl: 'http://node/track-1' });
    await flush();
    expect(player.filler).toBeNull();
    expect(media.src).toBe('http://node/track-1');
    act(() => media.emit('loadedmetadata'));
    expect(media.seeks[media.seeks.length - 1]).toBe(80);
  });

  it('plays no filler for a paused listener and keeps live paused', async () => {
    isReady.mockReturnValue(true);
    const view = render(app());
    await flush();
    await advance(view, 5);
    expect(player.filler).not.toBeNull();

    act(() => player.togglePlayPause());
    const { src } = FakeAudio.last;
    await advance(view, 30);
    expect(FakeAudio.last.src).toBe(src);

    finishLive({ audioUrl: 'http://node/track-1' });
    await flush();
    expect(player.filler).toBeNull();
    expect(FakeAudio.last.paused).toBe(true);
  });

  it('plays the next filler when one ends, without repeating it', async () => {
    isReady.mockReturnValue(true);
    const view = render(app());
    await flush();
    await advance(view, 5);
    const first = player.filler?.trackId;
    act(() => FakeAudio.last.emit('ended'));
    await advance(view, 2);
    expect(player.filler?.trackId).toBeTruthy();
    expect(player.filler?.trackId).not.toBe(first);
  });

  it('drops the filler when a playlist starts', async () => {
    isReady.mockReturnValue(true);
    const view = render(app());
    await flush();
    await advance(view, 5);
    act(() =>
      player.playPlaylist([{ trackId: 'p', title: 'P', url: 'http://node/p', durationMs: 1 }]),
    );
    await advance(view, 20);
    expect(player.filler).toBeNull();
    expect(FakeAudio.last.src).toBe('http://node/p');
  });

  it('prepares exactly the next three tracks, once, after live sound started', async () => {
    const view = render(app());
    await flush();
    finishLive({ audioUrl: 'http://node/track-1' });
    await flush();
    expect(warmed).toEqual([]);

    act(() => FakeAudio.last.emit('playing'));
    await flush();
    await advance(view, 30);
    expect(warmed).toEqual(['next-1-audio', 'next-2-audio', 'next-3-audio']);
  });

  it('prepares the following tracks of a playlist', async () => {
    render(app());
    await flush();
    act(() =>
      player.playPlaylist(
        ['a', 'b', 'c'].map((id) => ({
          trackId: id,
          title: id,
          url: `http://node/${id}`,
          durationMs: 1,
          resource: { service: 'AUDIO', name: 'Station', identifier: id },
        })),
      ),
    );
    act(() => FakeAudio.last.emit('playing'));
    await flush();
    expect(warmed).toEqual(['b', 'c']);
  });
});

describe('choosing a filler', () => {
  it('prefers tracks that are not coming up next and skips excluded ones', async () => {
    const pick = (ready: (id: string) => boolean) =>
      findFillerTrack(others, {
        exclude: new Set(['next-1']),
        avoid: new Set(['next-2', 'next-3', 'next-4']),
        isReady: async (item) => ready(item.trackId),
        isCancelled: () => false,
      });
    expect((await pick(() => true))?.trackId).toBe('old-1');
    expect((await pick((id) => id === 'next-3'))?.trackId).toBe('next-3');
    expect(await pick((id) => id === 'next-1')).toBeNull();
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
