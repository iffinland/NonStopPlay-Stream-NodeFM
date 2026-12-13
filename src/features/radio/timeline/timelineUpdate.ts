/* ============================================================
 * NodeFM Station — Timeline Update Rule
 *
 * Decides when newly loaded station data may replace the data in use,
 * so a listener who keeps the app open follows a changed schedule
 * without the current track being cut off.
 * ============================================================ */

import { resolveLiveState } from './RadioTimelineEngine';
import type { TimelineInput } from './timelineTypes';

/** A long track may keep a listener on the old schedule for at most this long. */
export const MAX_UPDATE_WAIT_MS = 10 * 60_000;
/** Switch just before the boundary, so the old schedule's next track never starts. */
const BOUNDARY_LEAD_MS = 1_500;

export function canApplyTimelineUpdate(
  current: TimelineInput,
  next: TimelineInput,
  nowUtcMs: number,
  waitingSinceUtcMs: number,
): boolean {
  const before = resolveLiveState(nowUtcMs, current);
  if (before.status !== 'ready') return true;
  const after = resolveLiveState(nowUtcMs, next);
  // Keep a working program instead of replacing it with a broken one.
  if (after.status !== 'ready') return false;

  if (
    before.live.trackId === after.live.trackId &&
    before.live.trackStartUtcMs === after.live.trackStartUtcMs
  ) {
    return true;
  }

  const endUtcMs = Math.min(
    before.live.trackEndUtcMs,
    before.live.nextTransitionUtcMs ?? Number.POSITIVE_INFINITY,
  );
  return (
    endUtcMs - nowUtcMs <= BOUNDARY_LEAD_MS ||
    before.live.trackStartUtcMs >= waitingSinceUtcMs ||
    nowUtcMs - waitingSinceUtcMs >= MAX_UPDATE_WAIT_MS
  );
}
