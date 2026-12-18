/* ============================================================
 * NodeFM Station — Playlist Cover
 *
 * A playlist shows, in this order: its own cover, the cover of a
 * track in its latest version, or the default cover. The own cover
 * is optional and is published as an IMAGE resource together with
 * the playlist record in one Hub approval.
 * ============================================================ */

import { publishMultipleResources, type PublishMultipleResource } from '../../../qortium/qdn';
import type { Playlist, PlaylistVersionTrack, QdnResourceRef, Track } from '../../../types/domain';
import { buildTrackCoverPublishResource } from '../../library/services/coverService';
import { isValidQdnResourceRef } from '../../tracks/services/trackService';

/** A cover image chosen by the user, read by `readCoverFile`. */
export type PlaylistCoverUpload = {
  file: File;
  bytesBase64: string;
};

/** The playlist's own cover, when it is a usable QDN reference. */
export function getOwnPlaylistCover(playlist: Pick<Playlist, 'cover'>): QdnResourceRef | undefined {
  return isValidQdnResourceRef(playlist.cover) ? playlist.cover : undefined;
}

/** The first track in playlist order that has a usable cover. */
export function pickTrackCover(
  versionTracks: readonly Pick<PlaylistVersionTrack, 'trackId'>[],
  tracksById: ReadonlyMap<string, Pick<Track, 'cover'>>,
): QdnResourceRef | undefined {
  for (const { trackId } of versionTracks) {
    const cover = tracksById.get(trackId)?.cover;
    if (isValidQdnResourceRef(cover)) return cover;
  }
  return undefined;
}

/** How many tracks a card reads at most while it looks for a cover. */
export const PLAYLIST_COVER_LOOKUP_LIMIT = 6;

const lookupCache = new Map<string, Promise<QdnResourceRef | undefined>>();

/**
 * Find a track cover for a playlist card by reading its tracks one by one,
 * stopping at the first cover. A track that cannot be read is skipped. The
 * result is kept per `cacheKey` (use the version id) for this session.
 */
export function findPlaylistTrackCover(
  cacheKey: string,
  versionTracks: readonly PlaylistVersionTrack[],
  loadTrack: (versionTrack: PlaylistVersionTrack) => Promise<Pick<Track, 'cover'> | null>,
  limit = PLAYLIST_COVER_LOOKUP_LIMIT,
): Promise<QdnResourceRef | undefined> {
  const cached = lookupCache.get(cacheKey);
  if (cached) return cached;

  const lookup = (async () => {
    for (const versionTrack of versionTracks.slice(0, limit)) {
      try {
        const cover = (await loadTrack(versionTrack))?.cover;
        if (isValidQdnResourceRef(cover)) return cover;
      } catch {
        // A removed or unreadable track has no cover to offer.
      }
    }
    return undefined;
  })();
  lookupCache.set(cacheKey, lookup);
  return lookup;
}

/** For tests. */
export function clearPlaylistCoverLookupCache(): void {
  lookupCache.clear();
}

/**
 * Publish the playlist record with a new own cover (`upload`) or without one
 * (`null`). The image and the record go in one batch; the playlist changes
 * only when Hub confirms both.
 */
export async function publishPlaylistCover(
  playlist: Playlist,
  upload: PlaylistCoverUpload | null,
  publisherName: string,
  playlistResource: (playlist: Playlist) => PublishMultipleResource,
): Promise<Playlist> {
  const name = publisherName.trim();
  if (!name) throw new Error('A registered Qortal name is required to change the cover.');

  const image = upload
    ? buildTrackCoverPublishResource({
        publisherName: name,
        title: playlist.title,
        file: upload.file,
        bytesBase64: upload.bytesBase64,
      })
    : null;

  const updated: Playlist = { ...playlist, updatedAt: new Date().toISOString() };
  if (image) updated.cover = image.ref;
  else delete updated.cover;

  const record = playlistResource(updated);
  const resources = image ? [image.resource, record] : [record];

  let failure: string | undefined;
  let confirmed = false;
  try {
    const response = await publishMultipleResources(resources);
    confirmed =
      response.accepted &&
      resources.every((resource) =>
        response.published.some((entry) => entry.resource.identifier === resource.identifier),
      );
    failure = response.failures[0]?.error;
  } catch (error) {
    failure = error instanceof Error ? error.message : 'Unknown error';
  }

  if (!confirmed) {
    throw new Error(`Failed to save the playlist cover: ${failure ?? 'Hub did not confirm it.'}`);
  }
  return updated;
}
