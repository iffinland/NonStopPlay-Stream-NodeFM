/* ============================================================
 * NodeFM Station — Small download icon for one track
 * ============================================================ */

import { useState } from 'react';
import type { Track } from '../../../types/domain';
import { downloadTrackAudio } from '../services/trackDownload';

export function TrackDownloadButton({ track }: { track: Track }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = busy
    ? `Preparing ${track.title}…`
    : error
      ? `Download failed: ${error}`
      : `Download ${track.title}`;

  return (
    <button
      className={`track-icon-button${error ? ' track-icon-button--error' : ''}`}
      type="button"
      aria-label={label}
      title={label}
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        setError(null);
        try {
          await downloadTrackAudio(track);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unknown error');
        } finally {
          setBusy(false);
        }
      }}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
