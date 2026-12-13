/* ============================================================
 * NodeFM Station — Playback Types
 *
 * Player mode and state types for the global audio engine.
 * ============================================================ */

import type { QdnResourceRef } from '../types/domain';

export type PlayerMode = 'LIVE' | 'PLAYLIST';

export type PlaybackState =
  'idle' | 'resolving' | 'preparing' | 'buffering' | 'ready' | 'playing' | 'paused' | 'error';

/** Playback was started and not paused, whether or not sound is audible yet. */
export function isPlaybackActive(state: PlaybackState): boolean {
  return state === 'playing' || state === 'buffering';
}

export type AudioTrack = {
  url: string;
  trackId: string;
  title: string;
  artist?: string;
  coverUrl?: string;
  durationMs: number;
  /** The QDN resource behind `url`; lets the next queue tracks be prepared. */
  resource?: QdnResourceRef;
};

export type PlaylistQueueState = {
  tracks: readonly AudioTrack[];
  order: readonly number[];
  position: number;
  shuffleEnabled: boolean;
  loopEnabled: boolean;
};

export type PlayerState = {
  mode: PlayerMode;
  playbackState: PlaybackState;
  currentTrack: AudioTrack | null;
  currentOffsetSec: number;
  volume: number;
  muted: boolean;
  error: string | null;
  playlistQueue: PlaylistQueueState | null;
};
