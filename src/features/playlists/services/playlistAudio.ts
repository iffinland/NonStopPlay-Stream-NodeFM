/* ============================================================
 * NodeFM Station — Playlist Audio
 *
 * Builds the audio queue for a playlist. Only the first track must be on
 * the node before playback starts; the next ones are prepared while it
 * plays (useWarmUpcoming). Unavailable tracks are left out.
 * ============================================================ */

import type { AudioTrack } from '../../../audio/playbackTypes';
import { ensureQdnResourceReady, getQdnResourceStreamUrl } from '../../../qortium/qdn';
import type { Track } from '../../../types/domain';
import { resolveTrackCoverUrl } from '../../radio/player/resolveTrackPlayback';
import { mapWithConcurrency } from '../../../utils/mapConcurrent';

const URL_CONCURRENCY = 4;
/** Limits on looking for a track that can start, so an offline node fails soon. */
const MAX_START_ATTEMPTS = 5;
const NEXT_ATTEMPT_STALL_CHECKS = 4;

export type PlaylistAudioResolution = {
  tracks: AudioTrack[];
  /** Position in `tracks` where playback can start now. */
  startIndex: number;
  missing: Array<{ index: number; trackId: string; title: string }>;
};

export async function resolvePlaylistAudio(
  entries: ReadonlyArray<{ track: Track }>,
  options: { startIndex?: number; isCancelled?: () => boolean } = {},
): Promise<PlaylistAudioResolution> {
  const resolved = await mapWithConcurrency(
    entries.map((entry, index) => ({ entry, index })),
    URL_CONCURRENCY,
    async ({ entry, index }) => {
      const { track } = entry;
      let audio: AudioTrack | null = null;
      try {
        audio = {
          url: await getQdnResourceStreamUrl(track.audio),
          trackId: track.trackId,
          title: track.title,
          artist: track.artist,
          coverUrl: await resolveTrackCoverUrl(track),
          durationMs: track.durationMs,
          resource: track.audio,
        };
      } catch {
        // Not published, or the node could not answer: left out of the queue.
      }
      return { index, track, audio };
    },
  );

  // Find the first playable track, from the requested one onwards and then
  // from the beginning.
  const requested = options.startIndex ?? 0;
  const searchOrder = [...resolved.slice(requested), ...resolved.slice(0, requested)];
  let first: AudioTrack | null = null;
  let attempts = 0;

  for (const item of searchOrder) {
    if (options.isCancelled?.() || attempts >= MAX_START_ATTEMPTS) break;
    if (!item.audio) continue;
    attempts += 1;
    try {
      await ensureQdnResourceReady(item.track.audio, {
        isCancelled: options.isCancelled,
        ...(attempts > 1 ? { retries: NEXT_ATTEMPT_STALL_CHECKS } : {}),
      });
      first = item.audio;
      break;
    } catch {
      item.audio = null;
    }
  }

  const tracks = first ? resolved.flatMap((item) => item.audio ?? []) : [];
  return {
    tracks,
    startIndex: first ? tracks.indexOf(first) : 0,
    missing: resolved
      .filter((item) => item.audio === null)
      .map(({ index, track }) => ({ index, trackId: track.trackId, title: track.title })),
  };
}
