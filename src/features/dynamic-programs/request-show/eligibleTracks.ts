import type { Station, Track } from '../../../types/domain';
import { isValidDurationMs } from '../../../utils/duration';

/** Library tracks a Request Show may use: a known length, and not a jingle. */
export function getRequestShowTracks(tracks: readonly Track[], station: Station | null): Track[] {
  const jingleIds = new Set(station?.jingles?.tracks.map((track) => track.trackId));
  return tracks.filter(
    (track) => isValidDurationMs(track.durationMs) && !jingleIds.has(track.trackId),
  );
}
