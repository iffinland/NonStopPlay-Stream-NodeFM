/* ============================================================
 * NodeFM Station — Cover Image
 *
 * Shows a cover directly from its URL. The node may still be downloading
 * it, so a failed image shows the fallback and is tried again.
 * ============================================================ */

import { useEffect, useState, type ReactNode } from 'react';

const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];

type CoverImageProps = { src?: string; className: string; fallback: ReactNode };

function LoadedCover({ src, className, fallback }: CoverImageProps) {
  const [failures, setFailures] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const delay = RETRY_DELAYS_MS[failures - 1];
    if (!failed || delay === undefined) return;
    const timer = window.setTimeout(() => setFailed(false), delay);
    return () => window.clearTimeout(timer);
  }, [failed, failures]);

  if (failed) return <>{fallback}</>;
  return (
    <img
      className={className}
      src={src}
      alt=""
      onError={() => {
        setFailures((count) => count + 1);
        setFailed(true);
      }}
    />
  );
}

export function CoverImage(props: CoverImageProps) {
  // The key starts over when the cover changes.
  return props.src ? <LoadedCover key={props.src} {...props} /> : <>{props.fallback}</>;
}
