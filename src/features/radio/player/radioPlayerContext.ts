/* ============================================================
 * NodeFM Station — Radio Player Context
 *
 * Consumer contexts for the single live-radio controller.
 *
 * Split by update rate (B-06) so pages re-render only for what they
 * read:
 * - controls: stable callbacks, never change after mount;
 * - timeline state: the live timeline and playback messages, changes
 *   at most once per clock tick;
 * - player state: read fast-changing AudioEngine fields through
 *   `usePlayerStateSelector` (audio module) instead of a context.
 * The full controller context remains for callers that need it all.
 * ============================================================ */

import { createContext, useContext } from 'react';
import type { LiveRadioPlayer } from './useLiveRadioPlayer';

export type LiveRadioControls = Pick<
  LiveRadioPlayer,
  | 'togglePlayPause'
  | 'playPlaylist'
  | 'playNext'
  | 'playPrevious'
  | 'togglePlaylistShuffle'
  | 'togglePlaylistLoop'
  | 'seek'
  | 'returnToLive'
  | 'setVolume'
  | 'toggleMute'
  | 'retry'
>;

export type LiveRadioTimelineState = Pick<
  LiveRadioPlayer,
  'timeline' | 'playbackError' | 'playbackWarning' | 'preparation' | 'filler'
>;

export const RadioPlayerContext = createContext<LiveRadioPlayer | null>(null);
export const RadioPlayerControlsContext = createContext<LiveRadioControls | null>(null);
export const RadioTimelineStateContext = createContext<LiveRadioTimelineState | null>(null);

function required<T>(value: T | null, hook: string): T {
  if (!value) {
    throw new Error(`${hook} must be used within LiveRadioPlayerProvider.`);
  }

  return value;
}

/** Everything, including player state; re-renders on every progress tick. */
export function useLiveRadioPlayerContext(): LiveRadioPlayer {
  return required(useContext(RadioPlayerContext), 'useLiveRadioPlayerContext');
}

/** Stable playback controls; never causes a re-render after mount. */
export function useLiveRadioControls(): LiveRadioControls {
  return required(useContext(RadioPlayerControlsContext), 'useLiveRadioControls');
}

/** Live timeline and playback messages; changes at most once per clock tick. */
export function useLiveRadioTimelineState(): LiveRadioTimelineState {
  return required(useContext(RadioTimelineStateContext), 'useLiveRadioTimelineState');
}
