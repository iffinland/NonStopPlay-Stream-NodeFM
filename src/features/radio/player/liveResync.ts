/* ============================================================
 * NodeFM Station — Live Resync Policy
 *
 * Decides when a playing live track may be moved to the station clock.
 * A seek outside the buffered range cancels the running download and
 * starts another one. On a slow connection, repeating that every few
 * seconds prevented playback completely.
 * ============================================================ */

/** Drift that is corrected when the target is already buffered. */
export const HARD_RESYNC_SEC = 3;
/** Drift worth interrupting playback for when the target is not buffered. */
export const UNBUFFERED_RESYNC_SEC = 30;
/**
 * Minimum time after a load, and between two corrections that are not
 * buffered. A slow start leaves the listener somewhat behind the clock;
 * that is better than silence for another download.
 */
export const UNBUFFERED_RESYNC_COOLDOWN_MS = 5 * 60_000;

export function shouldResyncLive(input: {
  expectedSec: number;
  actualSec: number;
  targetBuffered: boolean;
  msSinceUnbufferedResync: number;
}): boolean {
  const drift = Math.abs(input.actualSec - input.expectedSec);
  if (drift <= HARD_RESYNC_SEC) return false;
  if (input.targetBuffered) return true;

  return (
    drift > UNBUFFERED_RESYNC_SEC && input.msSinceUnbufferedResync >= UNBUFFERED_RESYNC_COOLDOWN_MS
  );
}
