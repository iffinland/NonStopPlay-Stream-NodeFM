/* ============================================================
 * NodeFM Station — "Add Tracks" quick filters
 *
 * Pure helpers for the playlist editor: hide tracks that are already in the
 * playlist and show only tracks that reached the station recently.
 * ============================================================ */

import type { Track } from '../../types/domain';

export type AddedWithin = 'all' | 'since-version' | '24h' | '7d' | '30d';

const HOUR_MS = 60 * 60 * 1000;

const WINDOW_MS: Record<'24h' | '7d' | '30d', number> = {
  '24h': 24 * HOUR_MS,
  '7d': 7 * 24 * HOUR_MS,
  '30d': 30 * 24 * HOUR_MS,
};

/**
 * The earliest "added to station" time the choice keeps, or null for all
 * tracks. `sinceVersionMs` is the publish time of the playlist's latest
 * version; without one, "since version" keeps everything.
 */
export function addedAfterMs(
  choice: AddedWithin,
  nowMs: number,
  sinceVersionMs: number | null,
): number | null {
  switch (choice) {
    case 'all':
      return null;
    case 'since-version':
      return sinceVersionMs;
    default:
      return nowMs - WINDOW_MS[choice];
  }
}

export type AddableTrackOptions = {
  inPlaylist: ReadonlySet<string>;
  hideInPlaylist: boolean;
  /** Keep only tracks added to the station after this time (ms). */
  addedAfter: number | null;
  addedAt: (track: Track) => number;
};

/** Keeps the order of `tracks`. */
export function selectAddableTracks(
  tracks: readonly Track[],
  { inPlaylist, hideInPlaylist, addedAfter, addedAt }: AddableTrackOptions,
): Track[] {
  return tracks.filter(
    (track) =>
      (!hideInPlaylist || !inPlaylist.has(track.trackId)) &&
      (addedAfter === null || addedAt(track) > addedAfter),
  );
}
