/* ============================================================
 * NodeFM Station — Filler Track
 *
 * While the live track is still downloading, the player may play another
 * station track that is already on the node. The shared live timeline is
 * not changed: the player joins live as soon as the live track is ready.
 * ============================================================ */

import type { Track } from '../../../types/domain';

const READY_CHECK_BATCH = 3;
/** A cold node may have nothing ready; do not ask about the whole library. */
const MAX_READY_CHECKS = 24;

/** Find a random ready track. `avoid` tracks (coming up next) are used last. */
export async function findFillerTrack(
  tracks: readonly Track[],
  options: {
    exclude: ReadonlySet<string>;
    avoid: ReadonlySet<string>;
    isReady: (track: Track) => Promise<boolean>;
    isCancelled: () => boolean;
    random?: () => number;
  },
): Promise<Track | null> {
  const random = options.random ?? Math.random;
  const order = tracks
    .filter((track) => !options.exclude.has(track.trackId))
    .map((track) => ({ track, rank: (options.avoid.has(track.trackId) ? 1 : 0) + random() }))
    .sort((left, right) => left.rank - right.rank)
    .slice(0, MAX_READY_CHECKS)
    .map((item) => item.track);

  for (let start = 0; start < order.length; start += READY_CHECK_BATCH) {
    const batch = order.slice(start, start + READY_CHECK_BATCH);
    const ready = await Promise.all(batch.map((track) => options.isReady(track)));
    if (options.isCancelled()) return null;

    const index = ready.indexOf(true);
    if (index >= 0) return batch[index];
  }

  return null;
}
