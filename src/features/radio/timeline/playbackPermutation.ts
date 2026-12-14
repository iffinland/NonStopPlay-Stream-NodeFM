/* ============================================================
 * NodeFM Station — Playback Permutation Helpers
 *
 * Converts immutable PlaylistVersion track lists into a
 * deterministic playback order for one scheduled occurrence or
 * AutoDJ session. The original version array is never mutated.
 * ============================================================ */

import type { PlaylistVersionTrack, ScheduleEvent } from '../../../types/domain';
import { buildCanonicalSeed, shuffleDeterministic } from '../../../utils/deterministicShuffle';
import { parseUtcTimestampMs } from './timelineMath';

const SCHEDULED_PLAYLIST_SEED_NAMESPACE = 'nodefm-scheduled-playlist';
const AUTODJ_SESSION_SEED_NAMESPACE = 'nodefm-autodj-session';

export function buildScheduledPlaylistPermutationSeed(
  stationId: string,
  playlistVersionId: string,
  scheduleEventId: string,
  occurrenceStartUtcMs: number,
): string {
  return buildCanonicalSeed([
    SCHEDULED_PLAYLIST_SEED_NAMESPACE,
    stationId,
    playlistVersionId,
    scheduleEventId,
    occurrenceStartUtcMs,
  ]);
}

export function buildAutoDjSessionPermutationSeed(
  stationId: string,
  playlistVersionId: string,
  sessionBoundaryUtcMs: number,
): string {
  return buildCanonicalSeed([
    AUTODJ_SESSION_SEED_NAMESPACE,
    stationId,
    playlistVersionId,
    sessionBoundaryUtcMs,
  ]);
}

/**
 * Return the deterministic AutoDJ session boundary UTC ms.
 *
 * A session starts at the station epoch until the first schedule ends;
 * after that it starts at the most recently ended schedule event. This
 * makes each schedule -> AutoDJ transition derive a fresh order while
 * keeping refreshes and mid-session joins stable.
 */
export function resolveAutoDjSessionBoundaryUtcMs(
  nowUtcMs: number,
  stationEpochUtcMs: number,
  scheduleEvents: readonly ScheduleEvent[],
): number {
  let boundaryUtcMs = stationEpochUtcMs;

  for (const event of scheduleEvents) {
    const endUtcMs = parseUtcTimestampMs(event.endUtc);

    if (endUtcMs !== null && endUtcMs <= nowUtcMs && endUtcMs > boundaryUtcMs) {
      boundaryUtcMs = endUtcMs;
    }
  }

  return boundaryUtcMs;
}

/** Derive a deterministic playback permutation of immutable version tracks. */
export function permutePlaylistVersionTracks(
  tracks: readonly PlaylistVersionTrack[],
  seed: string,
): PlaylistVersionTrack[] {
  return shuffleDeterministic(tracks, seed);
}

/** The first named artist, so "A" and "A feat. B" count as the same. */
function artistKey(track: PlaylistVersionTrack): string | null {
  if (typeof track.artist !== 'string') return null;
  const name = track.artist.normalize('NFC').toLowerCase().trim();
  const [first] = name.split(/\s*[,;]\s*|\s+(?:&|feat\.?|ft\.?|featuring|vs\.?)\s+/);
  return first || name || null;
}

/**
 * Keep songs of one artist apart, also where the loop starts again. The order
 * changes as little as possible. An artist with more than half of the songs
 * cannot be kept apart completely. Tracks without an artist fit anywhere.
 * Every listener must get the same result: do not depend on anything else.
 */
export function separateArtists(order: readonly PlaylistVersionTrack[]): PlaylistVersionTrack[] {
  const remaining = order.map((track) => ({ track, artist: artistKey(track) }));
  const counts = new Map<string, number>();
  for (const { artist } of remaining) {
    if (artist) counts.set(artist, (counts.get(artist) ?? 0) + 1);
  }

  const result: typeof remaining = [];
  let previous: string | null = null;
  while (remaining.length > 0) {
    // An artist with over half of the remaining songs must come now.
    let pressing: string | null = null;
    for (const [artist, count] of counts) {
      if (count * 2 > remaining.length) pressing = artist;
    }
    const index: number =
      pressing && pressing !== previous
        ? remaining.findIndex((item) => item.artist === pressing)
        : remaining.findIndex((item) => item.artist === null || item.artist !== previous);
    const [next] = remaining.splice(Math.max(0, index), 1);
    if (next.artist) counts.set(next.artist, counts.get(next.artist)! - 1);
    result.push(next);
    previous = next.artist;
  }

  // The last song is followed by the first one.
  const last = result[result.length - 1];
  if (result.length > 2 && last.artist && last.artist === result[0].artist) {
    const fits = (item: { artist: string | null }) => item.artist !== last.artist;
    const before = result[result.length - 2];
    const target = result.findIndex(
      (item, index) =>
        index > 0 && index < result.length - 1 && fits(item) && fits(result[index - 1]),
    );
    if (fits(before) && target > 0) result.splice(target, 0, result.pop()!);
  }

  return result.map((item) => item.track);
}

/**
 * Prevent the immediately previous scheduled track from being repeated as
 * the first AutoDJ track when an alternative exists. The adjustment is a
 * deterministic rotation, so mid-session join math remains stable.
 */
export function avoidImmediateTrackRepeat(
  order: readonly PlaylistVersionTrack[],
  previousTrackId: string | null,
): PlaylistVersionTrack[] {
  if (!previousTrackId || order.length < 2) {
    return [...order];
  }

  if (order[0].trackId !== previousTrackId) {
    return [...order];
  }

  const replacementIndex = order.findIndex(
    (track, index) => index > 0 && track.trackId !== previousTrackId,
  );

  if (replacementIndex === -1) {
    return [...order];
  }

  return [...order.slice(replacementIndex), ...order.slice(0, replacementIndex)];
}
