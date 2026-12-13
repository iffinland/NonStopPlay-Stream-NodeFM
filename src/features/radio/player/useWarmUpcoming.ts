/* ============================================================
 * NodeFM Station — useWarmUpcoming
 *
 * Asks the node to download the next tracks while the current one plays,
 * so a track change does not start with a download.
 * ============================================================ */

import { useEffect } from 'react';
import { ensureQdnResourceReady } from '../../../qortium/qdn';
import { isBlockedQdnNameError, isConfirmedQdnNotFoundError } from '../../../qortium/qdnReadError';
import type { QdnResourceRef } from '../../../types/domain';

/** How many upcoming tracks are prepared. */
export const WARM_TRACK_COUNT = 3;
const WARM_RETRY_MS = 60_000;

export function useWarmUpcoming(resources: readonly QdnResourceRef[], enabled: boolean): void {
  // The list is rebuilt every second; its content changes only with the track.
  const key = JSON.stringify(
    resources.map(({ service, name, identifier }) => ({ service, name, identifier })),
  );

  useEffect(() => {
    const refs = JSON.parse(key) as QdnResourceRef[];
    if (!enabled || refs.length === 0) return;

    let cancelled = false;
    let timer: number | undefined;

    // One at a time, in playing order, to leave bandwidth for the current track.
    const run = async () => {
      let retry = false;
      for (const ref of refs) {
        if (cancelled) return;
        try {
          await ensureQdnResourceReady(ref, { isCancelled: () => cancelled });
        } catch (error) {
          retry ||= !isConfirmedQdnNotFoundError(error) && !isBlockedQdnNameError(error);
        }
      }
      if (retry && !cancelled) timer = window.setTimeout(() => void run(), WARM_RETRY_MS);
    };
    void run();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, enabled]);
}
