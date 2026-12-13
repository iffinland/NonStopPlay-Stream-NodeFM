// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { PlayerState } from '../audio/playbackTypes';
import { useMediaSession } from '../features/radio/player/useMediaSession';

const handlers: Record<string, (() => void) | null> = {};
const session = {
  metadata: null as null | Record<string, unknown>,
  playbackState: 'none',
  setActionHandler: (action: string, handler: (() => void) | null) => {
    handlers[action] = handler;
  },
};
const controls = { togglePlayPause: vi.fn(), playNext: vi.fn(), playPrevious: vi.fn() };

function Harness({ state }: { state: PlayerState }) {
  useMediaSession(state, controls);
  return null;
}
const playing = {
  mode: 'LIVE',
  playbackState: 'playing',
  currentTrack: { url: '/a', trackId: 't', title: 'Song', artist: 'Artist', coverUrl: '/cover' },
} as unknown as PlayerState;

beforeEach(() => {
  Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true });
  vi.stubGlobal(
    'MediaMetadata',
    class {
      constructor(init: object) {
        Object.assign(this, init);
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaSession');
});

describe('system media controls (U-07)', () => {
  it('shows the track and lets the system pause and resume live radio', () => {
    const view = render(<Harness state={playing} />);
    expect(session.metadata).toMatchObject({
      title: 'Song',
      artist: 'Artist',
      artwork: [{ src: 'http://localhost:3000/cover' }],
    });
    expect(session.playbackState).toBe('playing');
    expect(handlers.nexttrack).toBeNull();
    handlers.pause!();
    expect(controls.togglePlayPause).toHaveBeenCalledTimes(1);

    view.rerender(<Harness state={{ ...playing, playbackState: 'paused' }} />);
    expect(session.playbackState).toBe('paused');
    expect(handlers.pause).toBeNull();
    expect(handlers.play).toBe(controls.togglePlayPause);
  });

  it('offers next and previous in a playlist', () => {
    render(<Harness state={{ ...playing, mode: 'PLAYLIST' }} />);
    expect(handlers.nexttrack).toBe(controls.playNext);
    expect(handlers.previoustrack).toBe(controls.playPrevious);
  });
});
