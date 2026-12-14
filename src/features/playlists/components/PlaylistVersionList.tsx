/* ============================================================
 * NodeFM Station — Published Playlist Versions
 *
 * Versions are immutable. One that is the latest, the default rotation or
 * used by the schedule cannot be deleted.
 * ============================================================ */

import { memo } from 'react';
import type { PlaylistVersion } from '../../../types/domain';
import { formatDurationMs } from '../../../utils/duration';
import type { PlaylistVersionReference } from '../services/playlistVersionReferenceService';

type PlaylistVersionListProps = {
  versions: readonly PlaylistVersion[];
  latestVersionId: string;
  defaultRotationVersionId?: string;
  references: ReadonlyMap<string, PlaylistVersionReference[]>;
  /** Until the schedule is known, nothing may be deleted. */
  scheduleLoaded: boolean;
  /** `delete:`, `restore:` or `on-air:` and the version ID while that action runs. */
  busy: string | null;
  result: string | null;
  onRestore: (versionId: string) => void;
  onDelete: (versionId: string) => void;
  /** Absent until a station exists to play the version. */
  onPutOnAir?: (versionId: string) => void;
};

export const PlaylistVersionList = memo(function PlaylistVersionList({
  versions,
  latestVersionId,
  defaultRotationVersionId,
  references,
  scheduleLoaded,
  busy,
  result,
  onRestore,
  onDelete,
  onPutOnAir,
}: PlaylistVersionListProps) {
  return (
    <div className="playlist-editor__versions">
      <h3>Published Versions</h3>
      {result && <p className="form-success">{result}</p>}
      <div className="playlist-editor__version-list">
        {[...versions].reverse().map((v) => {
          const isLatest = v.versionId === latestVersionId;
          const isDefault = defaultRotationVersionId === v.versionId;
          const usedBy = references.get(v.versionId) ?? [];
          const hasBlockingReference = usedBy.length > 0 || isLatest || isDefault;
          const canDelete = !isLatest && !hasBlockingReference && scheduleLoaded;

          return (
            <div
              key={v.versionId}
              className={`playlist-editor__version-item ${isLatest ? 'playlist-editor__version-item--latest' : ''}`}
            >
              <div className="playlist-editor__version-item__main">
                <span>
                  <strong>v{v.versionNumber}</strong>
                  {isLatest && <span className="playlist-editor__version-badge">CURRENT</span>}
                  {isDefault && (
                    <span className="playlist-editor__version-badge">DEFAULT ROTATION</span>
                  )}
                </span>
                <span>{v.tracks.length} tracks</span>
                <span>{formatDurationMs(v.totalDurationMs)}</span>
                <span>{new Date(v.createdAt).toLocaleString()}</span>
                <span>
                  {usedBy.length > 0
                    ? `Referenced by ${usedBy
                        .map((reference) => reference.label || reference.id)
                        .join(', ')}`
                    : scheduleLoaded
                      ? 'Not referenced elsewhere'
                      : 'Checking schedule references…'}
                </span>
              </div>

              <div className="playlist-editor__version-item__actions">
                {!isDefault && onPutOnAir && (
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={() => onPutOnAir(v.versionId)}
                    disabled={busy !== null}
                    title="Replaces the current default rotation of the station."
                  >
                    Put on Air
                  </button>
                )}
                {!isLatest && (
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={() => onRestore(v.versionId)}
                    disabled={busy !== null}
                  >
                    Make Latest
                  </button>
                )}
                {canDelete && (
                  <button
                    className="button button--secondary playlist-editor__delete-btn"
                    type="button"
                    onClick={() => onDelete(v.versionId)}
                    disabled={busy !== null}
                  >
                    Delete
                  </button>
                )}
                {isLatest && <span className="playlist-editor__version-locked">Latest</span>}
                {!canDelete && !isLatest && hasBlockingReference && (
                  <span className="playlist-editor__version-locked">Delete blocked</span>
                )}
                {!canDelete && !isLatest && !hasBlockingReference && !scheduleLoaded && (
                  <span className="playlist-editor__version-locked">Delete unavailable</span>
                )}
                {busy === `delete:${v.versionId}` && <span>Deleting…</span>}
                {busy === `restore:${v.versionId}` && <span>Restoring…</span>}
                {busy === `on-air:${v.versionId}` && <span>Putting on air…</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
