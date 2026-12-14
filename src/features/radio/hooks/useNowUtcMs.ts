/* ============================================================
 * NodeFM Station — useNowUtcMs
 *
 * React hook for periodic UTC clock ticks. Timeline math stays
 * pure and receives this value explicitly.
 * ============================================================ */

import { useEffect, useState, type RefObject } from 'react';
import { getNowUtcMs } from '../timeline/clock';

/** Just after the boundary, so the new state is already in effect. */
const WAKE_MARGIN_MS = 5;

/** `wakeAtUtcMs` adds one tick at that moment, e.g. the next track change. */
export function useNowUtcMs(intervalMs = 1_000, wakeAtUtcMs?: RefObject<number | null>): number {
  const [nowUtcMs, setNowUtcMs] = useState(getNowUtcMs());

  useEffect(() => {
    let wakeTimer: number | undefined;
    const timer = window.setInterval(() => {
      const now = getNowUtcMs();
      setNowUtcMs(now);

      const wakeInMs = (wakeAtUtcMs?.current ?? 0) - now;
      if (wakeInMs > 0 && wakeInMs < intervalMs) {
        window.clearTimeout(wakeTimer);
        wakeTimer = window.setTimeout(
          () => setNowUtcMs(getNowUtcMs()),
          Math.ceil(wakeInMs) + WAKE_MARGIN_MS,
        );
      }
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(wakeTimer);
    };
  }, [intervalMs, wakeAtUtcMs]);

  return nowUtcMs;
}
