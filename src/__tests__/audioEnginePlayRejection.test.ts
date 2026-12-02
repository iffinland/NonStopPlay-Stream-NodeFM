/* ============================================================
 * NodeFM Station — AudioEngine play() rejection handling (C-01)
 *
 * A play() promise rejected because a newer load replaced the source
 * (or pause() interrupted it) must not put the player into `error`.
 * Real failures of the current source still do.
 * ============================================================ */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine, type AudioEngine } from '../audio';
import type { AudioTrack } from '../audio/playbackTypes';

type Deferred = { reject: (error: unknown) => void; resolve: () => void };

class FakeAudio {
  static instances: FakeAudio[] = [];
  static pending: Deferred[] = [];

  volume = 1;
  preload = 'auto';
  src = '';
  currentTime = 0;
  duration = 1000;

  constructor() {
    FakeAudio.instances.push(this);
  }

  addEventListener() {}

  load() {}

  pause() {}

  play() {
    return new Promise<void>((resolve, reject) => {
      FakeAudio.pending.push({ resolve, reject });
    });
  }
}

function track(id: string): AudioTrack {
  return { trackId: id, title: id, url: `https://example.com/${id}.mp3`, durationMs: 1000 };
}

async function settle() {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
}

describe('AudioEngine play() rejection handling (C-01)', () => {
  let engine: AudioEngine;

  beforeEach(() => {
    FakeAudio.instances = [];
    FakeAudio.pending = [];
    vi.stubGlobal('Audio', FakeAudio);
    engine = createAudioEngine();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores an AbortError from a play() superseded by a new load', async () => {
    engine.load(track('a'));
    engine.play();
    engine.load(track('b'));
    engine.play();

    FakeAudio.pending[0].reject(
      new DOMException('The play() request was interrupted by a new load request.', 'AbortError'),
    );
    await settle();

    expect(engine.getState().playbackState).not.toBe('error');
    expect(engine.getState().error).toBeNull();
    expect(engine.getState().currentTrack?.trackId).toBe('b');
  });

  it('ignores any rejection from a superseded play() in playlist mode', async () => {
    engine.enterPlaylistMode([track('a'), track('b'), track('c')]);
    engine.playNext();
    engine.playNext();

    FakeAudio.pending[0].reject(new Error('stale failure'));
    FakeAudio.pending[1].reject(new DOMException('interrupted', 'AbortError'));
    await settle();

    expect(engine.getState().playbackState).not.toBe('error');
    expect(engine.getState().currentTrack?.trackId).toBe('c');
  });

  it('ignores an AbortError caused by pause() on the current source', async () => {
    engine.load(track('a'));
    engine.play();
    engine.pause();

    FakeAudio.pending[0].reject(new DOMException('interrupted by pause()', 'AbortError'));
    await settle();

    expect(engine.getState().playbackState).not.toBe('error');
  });

  it('still reports a real failure of the current source', async () => {
    engine.load(track('a'));
    engine.play();

    FakeAudio.pending[0].reject(new DOMException('No supported source', 'NotSupportedError'));
    await settle();

    expect(engine.getState()).toMatchObject({
      playbackState: 'error',
      error: 'No supported source',
    });
  });

  it('keeps autoplay-policy rejections as paused', async () => {
    engine.load(track('a'));
    engine.play();

    FakeAudio.pending[0].reject(new DOMException('autoplay blocked', 'NotAllowedError'));
    await settle();

    expect(engine.getState().playbackState).toBe('paused');
  });
});
