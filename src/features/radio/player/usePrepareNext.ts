/* ============================================================
 * NodeFM Station — usePrepareNext
 *
 * Loads the next track into the player shortly before the current one
 * ends, so the change has no gap. Only audio that is already on the node
 * is prepared; useWarmUpcoming asks for the download much earlier.
 * ============================================================ */

import { useCallback, useEffect, useRef } from 'react';
import type { useAudioEngine } from '../../../audio';
import { getQdnResourceStreamUrl, isQdnResourceReady } from '../../../qortium/qdn';
import type { QdnResourceRef } from '../../../types/domain';

/** Long enough for a slow node, short enough not to keep two tracks in memory. */
export const PREPARE_LEAD_MS = 30_000;
const PREPARE_RETRY_MS = 5_000;

export type NextAudio = {
  resource: QdnResourceRef;
  /** Already known for playlist tracks. */
  url?: string;
};

const keyOf = ({ service, name, identifier }: QdnResourceRef) =>
  JSON.stringify([service, name, identifier]);

/** Returns a lookup for the URL of a track that is ready to start. */
export function usePrepareNext(
  engine: ReturnType<typeof useAudioEngine>,
  next: NextAudio | null,
): (resource: QdnResourceRef) => string | null {
  const preparedRef = useRef<{ key: string; url: string } | null>(null);
  const nextRef = useRef(next);
  nextRef.current = next;
  const nextKey = next ? keyOf(next.resource) : null;

  useEffect(() => {
    if (!nextKey) return;
    let cancelled = false;
    let timer: number | undefined;

    const prepare = async () => {
      const target = nextRef.current;
      if (!target) return;
      try {
        if (await isQdnResourceReady(target.resource)) {
          const url = target.url ?? (await getQdnResourceStreamUrl(target.resource));
          if (cancelled) return;
          preparedRef.current = { key: nextKey, url };
          engine.prepareNext(url);
          return;
        }
      } catch {
        // Try again below; the normal load still follows at the change.
      }
      if (!cancelled) timer = window.setTimeout(() => void prepare(), PREPARE_RETRY_MS);
    };
    void prepare();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [engine, nextKey]);

  return useCallback(
    (resource) => {
      const prepared = preparedRef.current;
      return prepared && prepared.key === keyOf(resource) && engine.isPrepared(prepared.url)
        ? prepared.url
        : null;
    },
    [engine],
  );
}
