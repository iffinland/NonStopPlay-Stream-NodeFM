/* ============================================================
 * NodeFM Station — AudioEngine Transition Tests
 *
 * The next track loads in a second media element and starts at once. The
 * previous live track fades out under it. Events of the element that no
 * longer plays must not change the player state.
 * ============================================================ */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine, type AudioEngine } from '../audio';
import type { AudioTrack } from '../audio/playbackTypes';

class FakeAudio extends EventTarget {
  static all: FakeAudio[] = [];
  static refuse: FakeAudio | null = null;
  volume = 1;
  preload = '';
  src = '';
  currentTime = 0;
  readyState = 0;
  paused = true;
  ended = false;

  constructor() {
    super();
    FakeAudio.all.push(this);
  }
  load() {
    this.ended = false;
  }
  removeAttribute() {
    this.src = '';
  }
  play() {
    if (FakeAudio.refuse === this) {
      return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    }
    this.paused = false;
    this.emit('play');
    this.emit('playing');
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

const track = (id: string): AudioTrack => ({
  url: `/${id}`,
  trackId: id,
  title: id,
  durationMs: 60_000,
});

let engine: AudioEngine;

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudio.all = [];
  FakeAudio.refuse = null;
  vi.stubGlobal('Audio', FakeAudio);
  engine = createAudioEngine();
});
afterEach(() => {
  engine.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function playLive(id: string, offsetSec = 0) {
  engine.load(track(id), offsetSec, { followClock: true });
  engine.play();
}

describe('track changes without a gap', () => {
  it('starts the prepared track at once and fades out the previous one', () => {
    playLive('a');
    engine.setVolume(0.5);
    engine.prepareNext('/b');
    const [first, second] = FakeAudio.all;
    expect(second.src).toBe('/b');
    expect(engine.getState().currentTrack?.trackId).toBe('a');

    playLive('b', 0.01);
    expect(second.paused).toBe(false);
    expect(second.volume).toBe(0.5);
    expect(second.currentTime).toBe(0);
    expect(first.paused).toBe(false);

    vi.advanceTimersByTime(1_000);
    expect(first.volume).toBeCloseTo(0.25);
    vi.advanceTimersByTime(1_100);
    expect(first.paused).toBe(true);
    expect(engine.getState()).toMatchObject({
      playbackState: 'playing',
      currentTrack: { trackId: 'b' },
    });
  });

  it('uses the two elements in turn', () => {
    playLive('a');
    for (const id of ['b', 'c', 'd']) {
      engine.prepareNext(`/${id}`);
      playLive(id);
      vi.advanceTimersByTime(3_000);
    }
    expect(FakeAudio.all).toHaveLength(2);
    expect(FakeAudio.all.map((audio) => audio.paused)).toEqual([true, false]);
  });

  it('joins a late change at the right position', () => {
    playLive('a');
    engine.prepareNext('/b');
    FakeAudio.all[1].readyState = 4;
    engine.load(track('b'), 12, { followClock: true });
    expect(FakeAudio.all[1].currentTime).toBe(12);
  });

  it('loads normally when another track comes, or the prepared one failed', () => {
    playLive('a');
    engine.prepareNext('/b');
    playLive('c');
    expect(FakeAudio.all[0].src).toBe('/c');
    expect(FakeAudio.all[1].src).toBe('');

    engine.prepareNext('/d');
    FakeAudio.all[1].emit('error');
    expect(engine.isPrepared('/d')).toBe(false);
    expect(engine.getState().playbackState).toBe('playing');
    playLive('d');
    expect(FakeAudio.all[0].src).toBe('/d');
  });

  it('silences the fading track with pause, and stays paused', () => {
    playLive('a');
    engine.prepareNext('/b');
    playLive('b');
    engine.pause();
    expect(FakeAudio.all.every((audio) => audio.paused)).toBe(true);
    vi.advanceTimersByTime(3_000);
    expect(engine.getState().playbackState).toBe('paused');
  });

  it('returns to the first element in a browser that refuses the second', async () => {
    playLive('a');
    engine.prepareNext('/b');
    FakeAudio.refuse = FakeAudio.all[1];
    playLive('b');
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeAudio.all[0]).toMatchObject({ src: '/b', paused: false });
    expect(engine.getState()).toMatchObject({
      playbackState: 'playing',
      currentTrack: { trackId: 'b' },
    });
    engine.prepareNext('/c');
    expect(engine.isPrepared('/c')).toBe(false);
  });

  it('continues a playlist from the prepared element, without a fade', () => {
    engine.enterPlaylistMode([track('a'), track('b')]);
    engine.prepareNext('/b');
    const [first, second] = FakeAudio.all;
    first.ended = true;
    first.emit('ended');
    expect(second.paused).toBe(false);
    expect(first.src).toBe('');
    expect(engine.getState().currentTrack?.trackId).toBe('b');
  });

  it('drops the prepared track when the listener returns to live', () => {
    engine.enterPlaylistMode([track('a'), track('b')]);
    engine.prepareNext('/b');
    engine.returnToLive();
    expect(engine.isPrepared('/b')).toBe(false);
    expect(FakeAudio.all[1].src).toBe('');
  });
});
