/* ============================================================
 * NodeFM Station — Track Cover Image
 *
 * Resolves a track cover QDN reference asynchronously without
 * blocking audio playback. Falls back to the supplied placeholder
 * while resolving or when the cover cannot be loaded. Without a cover, the
 * station picture is shown.
 * ============================================================ */

import { useEffect, useState, type ReactNode } from 'react';
import defaultCoverUrl from '../../../assets/default-cover.webp';
import type { QdnResourceRef } from '../../../types/domain';
import { resolveQdnCoverUrl } from '../../radio/player/resolveTrackPlayback';

type TrackCoverProps = {
  cover?: QdnResourceRef;
  placeholder: ReactNode;
  alt?: string;
  className?: string;
};

export function TrackCover({
  cover,
  placeholder,
  alt = '',
  className = 'track-card__cover-image',
}: TrackCoverProps) {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    if (!cover) {
      setCoverUrl(null);
      return;
    }

    resolveQdnCoverUrl(cover).then((url) => {
      if (!cancelled) {
        setCoverUrl(url ?? null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [cover]);

  if (!cover) {
    return <img className={className} src={defaultCoverUrl} alt={alt} />;
  }

  if (!coverUrl || failed) {
    return <>{placeholder}</>;
  }

  return <img className={className} src={coverUrl} alt={alt} onError={() => setFailed(true)} />;
}
