/* ============================================================
 * NodeFM Station — useBackoffRetry
 *
 * Retries a failed read by itself with growing delays, so a temporary
 * node error does not leave the radio stopped until someone presses
 * Retry. Only for reads: signed writes are never retried.
 * ============================================================ */

import { useEffect, useRef, useState } from 'react';

/** Delays before attempt 1, 2, 3 and every later attempt. */
export const RETRY_BACKOFF_MS = [5_000, 15_000, 30_000, 60_000] as const;

export function retryBackoffMs(attempt: number): number {
  const index = Math.min(Math.max(0, attempt), RETRY_BACKOFF_MS.length - 1);
  return RETRY_BACKOFF_MS[index];
}

/**
 * Call `retry` after each delay for as long as `failed` is true. `failed`
 * must be false while a load runs. `succeeded` resets the delay.
 */
export function useBackoffRetry(failed: boolean, succeeded: boolean, retry: () => void): void {
  const attemptRef = useRef(0);
  // Schedules the next attempt even if `failed` never visibly changed.
  const [attempts, setAttempts] = useState(0);
  const retryRef = useRef(retry);
  retryRef.current = retry;

  useEffect(() => {
    if (succeeded) attemptRef.current = 0;
  }, [succeeded]);

  useEffect(() => {
    if (!failed) return;

    const timer = window.setTimeout(() => {
      attemptRef.current += 1;
      retryRef.current();
      setAttempts((value) => value + 1);
    }, retryBackoffMs(attemptRef.current));

    return () => window.clearTimeout(timer);
  }, [failed, attempts]);
}
