/* ============================================================
 * NodeFM Station — Playlist Cover Image
 *
 * Shows the playlist's own cover, otherwise a cover of one of its
 * tracks, otherwise the default cover. A known track cover is used at
 * once; otherwise the tracks are read lazily, a few at most.
 * ============================================================ */

import { useEffect, useState, type ReactNode } from 'react';
import type { Playlist, PlaylistVersionTrack, QdnResourceRef, Track } from '../../../types/domain';
import { TrackCover } from '../../library/components/TrackCover';
import { findPlaylistTrackCover, getOwnPlaylistCover } from '../services/playlistCoverService';

export type PlaylistTrackCoverLookup = {
  /** Unique per playlist version, so the result can be reused. */
  cacheKey: string;
  versionTracks: PlaylistVersionTrack[];
  loadTrack: (versionTrack: PlaylistVersionTrack) => Promise<Pick<Track, 'cover'> | null>;
};

type PlaylistCoverImageProps = {
  playlist: Pick<Playlist, 'cover'>;
  /** A track cover already known to the page. */
  trackCover?: QdnResourceRef;
  /** How to find a track cover when none is known. */
  lookup?: PlaylistTrackCoverLookup;
  className: string;
  placeholder: ReactNode;
  alt?: string;
};

export function PlaylistCoverImage({
  playlist,
  trackCover,
  lookup,
  className,
  placeholder,
  alt = '',
}: PlaylistCoverImageProps) {
  const ownCover = getOwnPlaylistCover(playlist);
  const needsLookup = !ownCover && !trackCover && !!lookup && lookup.versionTracks.length > 0;
  const lookupKey = needsLookup ? lookup.cacheKey : null;
  const [found, setFound] = useState<{ key: string; cover?: QdnResourceRef } | null>(null);

  useEffect(() => {
    if (!lookupKey || !lookup) return;
    let cancelled = false;
    findPlaylistTrackCover(lookupKey, lookup.versionTracks, lookup.loadTrack).then((cover) => {
      if (!cancelled) setFound({ key: lookupKey, cover });
    });
    return () => {
      cancelled = true;
    };
    // The lookup is identified by its key; a new object with the same key is the same lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookupKey]);

  const lookedUp = found && found.key === lookupKey ? found.cover : undefined;
  const pending = needsLookup && (!found || found.key !== lookupKey);

  if (pending) return <>{placeholder}</>;

  return (
    <TrackCover
      cover={ownCover ?? trackCover ?? lookedUp}
      className={className}
      placeholder={placeholder}
      alt={alt}
    />
  );
}
