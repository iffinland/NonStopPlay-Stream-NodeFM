/* ============================================================
 * NodeFM Station — Resolve Track Playback
 *
 * Turns Track metadata into playable audio/cover URLs through
 * the QDN resource layer. This is deliberately outside the pure
 * timeline engine.
 * ============================================================ */

import defaultCoverUrl from '../../../assets/default-cover.webp';
import type { Track } from '../../../types/domain';
import type { QdnResourceRef } from '../../../types/domain';
import {
  ensureQdnResourceReady,
  getQdnResourceStreamUrl,
  type EnsureQdnResourceReadyOptions,
} from '../../../qortium/qdn';

export type ResolvedTrackPlayback = {
  audioUrl: string;
  coverUrl?: string;
};

export async function resolveTrackPlayback(
  track: Track,
  options: Pick<EnsureQdnResourceReadyOptions, 'onProgress' | 'isCancelled'> = {},
): Promise<ResolvedTrackPlayback> {
  // The URL does not depend on the download, so ask for both at once.
  const earlyUrl = getQdnResourceStreamUrl(track.audio).catch(() => null);
  await ensureQdnResourceReady(track.audio, options);
  const audioUrl = (await earlyUrl) ?? (await getQdnResourceStreamUrl(track.audio));

  return { audioUrl };
}

// URLs of covers that were ready once; lists ask for the same covers often.
const coverUrls = new Map<string, string>();
// Covers being resolved now: several list rows often show the same one.
const pendingCovers = new Map<string, Promise<string | undefined>>();
const COVER_CONCURRENCY = 8;
let activeCovers = 0;
const waitingCovers: Array<() => void> = [];

/** Test helper. */
export function clearCoverUrlCache(): void {
  coverUrls.clear();
}

/** For lists: waits until the cover is local, so many covers never block audio. */
export function resolveQdnCoverUrl(cover: QdnResourceRef): Promise<string | undefined> {
  const cacheKey = JSON.stringify([cover.service, cover.name, cover.identifier]);
  const cached = coverUrls.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const pending = pendingCovers.get(cacheKey);
  if (pending) return pending;

  const resolving = resolveCoverInTurn(cover, cacheKey).finally(() => {
    pendingCovers.delete(cacheKey);
  });
  pendingCovers.set(cacheKey, resolving);
  return resolving;
}

async function resolveCoverInTurn(
  cover: QdnResourceRef,
  cacheKey: string,
): Promise<string | undefined> {
  // A finished cover hands its place over, so the count stays correct.
  if (activeCovers < COVER_CONCURRENCY) activeCovers += 1;
  else await new Promise<void>((resolve) => waitingCovers.push(resolve));

  try {
    return await resolveCover(cover, cacheKey);
  } finally {
    const next = waitingCovers.shift();
    if (next) next();
    else activeCovers -= 1;
  }
}

async function resolveCover(cover: QdnResourceRef, cacheKey: string): Promise<string | undefined> {
  let ready = true;
  try {
    await ensureQdnResourceReady(cover, { retries: 8 });
  } catch {
    // Match the proven reference behavior: readiness polling is a
    // best-effort optimization, not a hard requirement for URL retrieval.
    ready = false;
  }

  try {
    const coverUrl = await getQdnResourceStreamUrl(cover);
    if (ready) coverUrls.set(cacheKey, coverUrl);
    return coverUrl;
  } catch {
    return undefined;
  }
}

/**
 * For the current track: the URL at once; CoverImage handles a late download.
 * A track without its own cover gets the station picture.
 */
export async function resolveTrackCoverUrl(track: Track): Promise<string | undefined> {
  if (!track.cover) {
    return defaultCoverUrl;
  }

  return getQdnResourceStreamUrl(track.cover).catch(() => undefined);
}
