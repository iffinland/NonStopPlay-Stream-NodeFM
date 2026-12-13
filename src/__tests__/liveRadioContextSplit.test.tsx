// @vitest-environment jsdom

/* ============================================================
 * NodeFM Station — Live Radio Context Split Tests (B-06)
 *
 * Pages that need only controls, the timeline or one player field must
 * not re-render on every player progress tick.
 * ============================================================ */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { AudioProvider } from '../audio/AudioProvider';
import { createAudioEngine, usePlayerStateSelector } from '../audio';
import type { LiveRadioPlayer } from '../features/radio/player/useLiveRadioPlayer';

let controller: LiveRadioPlayer;

vi.mock('../features/radio/player/useLiveRadioPlayer', () => ({
  useLiveRadioPlayer: () => controller,
}));

import { LiveRadioPlayerProvider } from '../features/radio/player/LiveRadioPlayerProvider';
import {
  useLiveRadioControls,
  useLiveRadioTimelineState,
} from '../features/radio/player/radioPlayerContext';

function makeController(overrides: Partial<LiveRadioPlayer> = {}): LiveRadioPlayer {
  const noop = () => {};
  return {
    timeline: { nowUtcMs: 1 } as LiveRadioPlayer['timeline'],
    playerState: {} as LiveRadioPlayer['playerState'],
    playbackError: null,
    playbackWarning: null,
    preparation: null,
    filler: null,
    togglePlayPause: noop,
    playPlaylist: noop,
    playNext: noop,
    playPrevious: noop,
    togglePlaylistShuffle: noop,
    togglePlaylistLoop: noop,
    seek: () => true,
    returnToLive: noop,
    setVolume: noop,
    toggleMute: noop,
    retry: noop,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('live radio context split (B-06)', () => {
  it('keeps the controls context stable while player state and timeline change', () => {
    controller = makeController();
    const renders = { controls: 0, timeline: 0 };
    const seen = new Set<unknown>();

    function ControlsConsumer() {
      seen.add(useLiveRadioControls());
      renders.controls += 1;
      return null;
    }
    function TimelineConsumer() {
      useLiveRadioTimelineState();
      renders.timeline += 1;
      return null;
    }
    const controlsChild = <ControlsConsumer />;
    const timelineChild = <TimelineConsumer />;
    let bump!: () => void;
    function Host({ children }: { children: ReactNode }) {
      const [, setTick] = useState(0);
      bump = () => setTick((value) => value + 1);
      return <LiveRadioPlayerProvider>{children}</LiveRadioPlayerProvider>;
    }

    render(
      <Host>
        {controlsChild}
        {timelineChild}
      </Host>,
    );
    expect(renders).toEqual({ controls: 1, timeline: 1 });

    // A player progress tick: new playerState, same timeline and callbacks.
    controller = { ...controller, playerState: {} as LiveRadioPlayer['playerState'] };
    act(() => bump());
    expect(renders).toEqual({ controls: 1, timeline: 1 });

    // A clock tick changes the timeline: only timeline consumers re-render.
    controller = { ...controller, timeline: { nowUtcMs: 2 } as LiveRadioPlayer['timeline'] };
    act(() => bump());
    expect(renders).toEqual({ controls: 1, timeline: 2 });
    expect(seen.size).toBe(1);
  });

  it('re-renders a selector consumer only when its selected field changes', () => {
    // jsdom does not implement media loading.
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    const engine = createAudioEngine();
    let renders = 0;
    function TrackConsumer() {
      usePlayerStateSelector((state) => state.currentTrack);
      renders += 1;
      return null;
    }

    render(
      <AudioProvider>
        <TrackConsumer />
      </AudioProvider>,
    );
    expect(renders).toBe(1);

    // Volume/mute notifications change player state but not the track.
    act(() => engine.setVolume(0.5));
    act(() => engine.toggleMute());
    expect(renders).toBe(1);

    act(() =>
      engine.load({ url: 'blob:track', trackId: 't-1', title: 'Track', durationMs: 1_000 }),
    );
    expect(renders).toBe(2);
  });
});
