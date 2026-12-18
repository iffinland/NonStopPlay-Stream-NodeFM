import { Spinner } from '../../components/Spinner';
/* ============================================================
 * NodeFM Station — Playlist Editor Page (Admin)
 *
 * Full playlist editor with:
 * - Track add/remove
 * - Drag-and-drop reordering
 * - Duration calculation
 * - Publish immutable version
 * - Version history
 * - Draft/public state
 * ============================================================ */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PageShell } from '../../components/PageShell';
import { LoadingState } from '../../components/LoadingState';
import { ErrorState } from '../../components/ErrorState';
import { QdnTransactionFlow } from '../../components/QdnTransactionFlow';
import {
  createQdnTransactionState,
  markQdnTransactionChunkActive,
  type QdnTransactionState,
} from '../../components/qdnTransactionFlow';
import { usePlaylists } from '../../hooks/usePlaylists';
import { useLibrary } from '../../hooks/useLibrary';
import { useStation, useStationIdentity } from '../../features/station';
import { useScheduler } from '../../features/scheduling';
import { formatDurationMs, calculateTotalDurationMs } from '../../utils/duration';
import { rotateArray, shuffleArray } from '../../utils/deterministicShuffle';
import {
  isPlaylistPublishable,
  createTrackSnapshot,
} from '../../features/playlists/services/playlistService';
import {
  getPlaylistDraft,
  savePlaylistDraft,
  clearPlaylistDraft,
  type PlaylistDraftTrack,
} from '../../features/playlists/services/playlistDraftStore';
import { findPlaylistVersionReferences } from '../../features/playlists/services/playlistVersionReferenceService';
import { DeletePlaylistButton } from '../../features/playlists/components/DeletePlaylistButton';
import { AddTracksPanel } from '../../features/playlists/components/AddTracksPanel';
import { PlaylistVersionList } from '../../features/playlists/components/PlaylistVersionList';
import { PlaylistCoverField } from '../../features/playlists/components/PlaylistCoverField';
import { PlaylistCoverImage } from '../../features/playlists/components/PlaylistCoverImage';
import { pickTrackCover } from '../../features/playlists/services/playlistCoverService';
import { TrackPrimaryLine } from '../../features/tracks';
import type { Track, PlaylistVersionTrack } from '../../types/domain';
import type { EditPlaylistInput } from '../../features/playlists/services/playlistService';

export default function PlaylistEditorPage() {
  const { playlistId } = useParams<{ playlistId: string }>();
  const navigate = useNavigate();
  const { ownerAddress } = useStationIdentity();
  const { station, saveStation } = useStation();
  const {
    events: scheduleEvents,
    recurrences: scheduleRecurrences,
    loaded: scheduleLoaded,
  } = useScheduler();

  const {
    loaded: plLoaded,
    loading: plLoading,
    error: plError,
    revision: playlistStoreRevision,
    getPlaylist,
    getVersions,
    getLatestVersion,
    editPlaylist,
    setPlaylistCover,
    duplicatePlaylist,
    publishVersion,
    deleteVersion,
    deletePlaylist,
    restoreVersionAsLatest,
    refresh: refreshPlaylists,
  } = usePlaylists();
  const { tracks: libraryTracks, loaded: libLoaded } = useLibrary();

  const playlist = playlistId ? getPlaylist(playlistId) : undefined;
  // `playlistStoreRevision` is a deliberate cache-buster for the store's
  // version list; the hook already returns a stable `getVersions` function.
  const versions = useMemo(
    () => (playlistId ? getVersions(playlistId) : []),
    [getVersions, playlistId, playlistStoreRevision], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const latestVersion = playlistId ? getLatestVersion(playlistId) : undefined;
  const libraryById = useMemo(
    () => new Map(libraryTracks.map((track) => [track.trackId, track])),
    [libraryTracks],
  );

  const [draftTracks, setDraftTracks] = useState<PlaylistDraftTrack[]>([]);
  const [draftInitialized, setDraftInitialized] = useState(false);
  const [draftOwnerAddress, setDraftOwnerAddress] = useState<string | null>(null);
  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editVisibility, setEditVisibility] = useState<'public' | 'private'>('private');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<string | null>(null);
  const [transaction, setTransaction] = useState<QdnTransactionState | null>(null);
  const [transactionTitle, setTransactionTitle] = useState('Publish Playlist Version');
  const [versionActionBusy, setVersionActionBusy] = useState<string | null>(null);
  const [versionActionResult, setVersionActionResult] = useState<string | null>(null);
  const [showAddTracks, setShowAddTracks] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  // The cover a playlist without its own shows: one from the tracks on screen.
  const trackCover = useMemo(
    () =>
      pickTrackCover(
        draftTracks.length > 0 ? draftTracks : (latestVersion?.tracks ?? []),
        libraryById,
      ),
    [draftTracks, latestVersion, libraryById],
  );

  const beginTransaction = useCallback((title: string, label: string) => {
    setTransactionTitle(title);
    setTransaction(createQdnTransactionState([{ id: 'write', label }], { retryable: true }));
    setTransaction((current) =>
      current ? markQdnTransactionChunkActive(current, 'write') : current,
    );
  }, []);

  const finishTransactionSuccess = useCallback((message: string) => {
    setTransaction((current) =>
      current
        ? {
            ...current,
            chunks: current.chunks.map((item) => ({ ...item, status: 'succeeded' as const })),
            phase: 'success' as const,
            successMessage: message,
            retryable: false,
          }
        : current,
    );
  }, []);

  const finishTransactionError = useCallback((error: unknown, fallback: string) => {
    const message = error instanceof Error ? error.message : fallback;
    setTransaction((current) =>
      current
        ? {
            ...current,
            chunks: current.chunks.map((item) =>
              item.status === 'active' ? { ...item, status: 'failed' as const } : item,
            ),
            phase: 'failed' as const,
            error: message,
            retryable: true,
          }
        : current,
    );
    return message;
  }, []);

  // Reset editor-local draft state whenever the account or playlist changes.
  useEffect(() => {
    setDraftTracks([]);
    setDraftInitialized(false);
    setDraftOwnerAddress(null);
    setEditingMeta(false);
    setError(null);
    setPublishResult(null);
    setTransaction(null);
    setVersionActionBusy(null);
    setVersionActionResult(null);
    setShowAddTracks(false);
    setDragIndex(null);
  }, [ownerAddress, playlistId]);

  useEffect(() => {
    if (draftInitialized || !playlist || !libLoaded) return;

    const storedDraft = ownerAddress
      ? getPlaylistDraft(ownerAddress, playlist.playlistId)
      : undefined;

    if (storedDraft !== undefined) {
      setDraftTracks(storedDraft);
    } else if (latestVersion && latestVersion.tracks.length > 0) {
      const mapped: PlaylistDraftTrack[] = [];
      for (const vt of latestVersion.tracks) {
        const track = libraryTracks.find((t) => t.trackId === vt.trackId);
        if (track) {
          mapped.push({
            trackId: track.trackId,
            durationMs: track.durationMs,
            title: track.title,
            artist: track.artist,
          });
        }
      }
      setDraftTracks(mapped);
    }

    setEditTitle(playlist.title);
    setEditDescription(playlist.description ?? '');
    setEditVisibility(playlist.visibility);
    setDraftOwnerAddress(ownerAddress);
    setDraftInitialized(true);
  }, [playlist, latestVersion, libraryTracks, libLoaded, draftInitialized, ownerAddress]);

  useEffect(() => {
    if (!draftInitialized || draftOwnerAddress !== ownerAddress || !playlist || !ownerAddress) {
      return;
    }

    savePlaylistDraft(ownerAddress, playlist.playlistId, draftTracks);
  }, [draftInitialized, draftOwnerAddress, ownerAddress, playlist, draftTracks]);

  const totalDurationMs = useMemo(
    () => calculateTotalDurationMs(draftTracks.map((t) => t.durationMs)),
    [draftTracks],
  );

  const isDirty = useMemo(() => {
    if (!latestVersion) return draftTracks.length > 0;
    if (draftTracks.length !== latestVersion.tracks.length) return true;
    return draftTracks.some((dt, i) => {
      const published = latestVersion.tracks[i];
      return (
        dt.trackId !== published.trackId || (dt.artist?.trim() ?? '') !== (published.artist ?? '')
      );
    });
  }, [draftTracks, latestVersion]);

  const publishableCheck = useMemo(
    () =>
      isPlaylistPublishable(
        draftTracks.map((t) => ({ trackId: t.trackId, durationMs: t.durationMs })),
      ),
    [draftTracks],
  );

  const versionReferences = useMemo(() => {
    const map = new Map<string, ReturnType<typeof findPlaylistVersionReferences>>();

    if (!playlist) return map;

    for (const version of versions) {
      map.set(
        version.versionId,
        findPlaylistVersionReferences({
          versionId: version.versionId,
          playlists: [playlist],
          scheduleEvents,
          scheduleRecurrences,
          station,
        }),
      );
    }

    return map;
  }, [playlist, scheduleEvents, scheduleRecurrences, station, versions]);

  const handleSaveMeta = useCallback(async () => {
    if (!playlist) return;
    setSaving(true);
    setError(null);
    beginTransaction('Save Playlist', 'Update playlist metadata');

    try {
      const input: EditPlaylistInput = {
        title: editTitle,
        description: editDescription || undefined,
        visibility: editVisibility,
      };
      await editPlaylist(playlist.playlistId, input);
      finishTransactionSuccess('Playlist metadata saved.');
      setEditingMeta(false);
    } catch (err) {
      setError(finishTransactionError(err, 'Failed to save.'));
    } finally {
      setSaving(false);
    }
  }, [
    beginTransaction,
    editPlaylist,
    editDescription,
    editTitle,
    editVisibility,
    finishTransactionError,
    finishTransactionSuccess,
    playlist,
  ]);

  const handleAddTrack = useCallback((track: Track) => {
    setDraftTracks((prev) =>
      prev.some((dt) => dt.trackId === track.trackId)
        ? prev
        : [
            ...prev,
            {
              trackId: track.trackId,
              durationMs: track.durationMs,
              title: track.title,
              artist: track.artist,
            },
          ],
    );
  }, []);

  const handleAddTracks = useCallback((tracks: Track[]) => {
    setDraftTracks((prev) => {
      const present = new Set(prev.map((dt) => dt.trackId));
      const added = tracks
        .filter((track) => {
          if (present.has(track.trackId)) return false;
          present.add(track.trackId);
          return true;
        })
        .map((track) => ({
          trackId: track.trackId,
          durationMs: track.durationMs,
          title: track.title,
          artist: track.artist,
        }));
      return added.length === 0 ? prev : [...prev, ...added];
    });
  }, []);

  const handleRemoveTrack = useCallback((trackId: string) => {
    setDraftTracks((prev) => prev.filter((t) => t.trackId !== trackId));
  }, []);

  const handleDragStart = useCallback((index: number) => {
    setDragIndex(index);
  }, []);

  const handleDragOver = useCallback(
    (index: number) => {
      if (dragIndex === null || dragIndex === index) return;

      setDraftTracks((prev) => {
        const next = [...prev];
        const [moved] = next.splice(dragIndex, 1);
        next.splice(index, 0, moved);
        return next;
      });
      setDragIndex(index);
    },
    [dragIndex],
  );

  const handleDragEnd = useCallback(() => {
    setDragIndex(null);
  }, []);

  const handleShuffleDraft = useCallback(() => {
    setDraftTracks((previous) => shuffleArray(previous));
  }, []);

  const handleRotateDraft = useCallback(() => {
    setDraftTracks((previous) => rotateArray(previous, 1));
  }, []);

  const handlePublish = useCallback(async () => {
    if (!playlist || !ownerAddress) return;
    setPublishing(true);
    setError(null);
    setPublishResult(null);
    setTransactionTitle('Publish Playlist Version');
    setTransaction(
      createQdnTransactionState(
        [
          { id: 'version', label: 'Publish immutable playlist version' },
          { id: 'pointer', label: 'Update playlist pointer' },
        ],
        { retryable: true },
      ),
    );

    const snapshot: PlaylistVersionTrack[] = createTrackSnapshot(draftTracks);

    const result = await publishVersion(
      {
        playlistId: playlist.playlistId,
        createdBy: ownerAddress,
        tracks: snapshot,
        lastVersion: latestVersion,
      },
      (chunk) => {
        setTransaction((current) =>
          current ? markQdnTransactionChunkActive(current, chunk) : current,
        );
      },
    );

    if (result.ok) {
      clearPlaylistDraft(ownerAddress, playlist.playlistId);
      setPublishResult(`Version ${result.version.versionNumber} published successfully.`);
      setTransaction((current) =>
        current
          ? {
              ...current,
              chunks: current.chunks.map((item) => ({ ...item, status: 'succeeded' as const })),
              phase: 'success' as const,
              successMessage: `Version ${result.version.versionNumber} published successfully.`,
              retryable: false,
            }
          : current,
      );
    } else if ('partial' in result && result.partial) {
      setTransaction((current) =>
        current
          ? {
              ...current,
              chunks: current.chunks.map((item) =>
                item.status === 'active' ? { ...item, status: 'failed' as const } : item,
              ),
              phase: 'partial' as const,
              error: result.error,
              retryable: true,
            }
          : current,
      );
    } else {
      setError(result.error);
      setTransaction((current) =>
        current
          ? {
              ...current,
              chunks: current.chunks.map((item) =>
                item.status === 'active' ? { ...item, status: 'failed' as const } : item,
              ),
              phase: 'failed' as const,
              error: result.error,
              retryable: true,
            }
          : current,
      );
    }

    setPublishing(false);
  }, [playlist, ownerAddress, draftTracks, latestVersion, publishVersion]);

  const handleDuplicate = useCallback(async () => {
    if (!playlist) return;
    beginTransaction('Duplicate Playlist', 'Duplicate playlist');
    try {
      await duplicatePlaylist(playlist.playlistId);
      finishTransactionSuccess('Playlist duplicated.');
    } catch (err) {
      setError(finishTransactionError(err, 'Failed to duplicate.'));
    }
  }, [
    beginTransaction,
    duplicatePlaylist,
    finishTransactionError,
    finishTransactionSuccess,
    playlist,
  ]);

  const handleDeleteVersion = useCallback(
    async (versionId: string) => {
      if (!playlist || versionActionBusy) return;

      setVersionActionBusy(`delete:${versionId}`);
      setVersionActionResult(null);
      setError(null);
      beginTransaction('Delete Playlist Version', 'Delete playlist version');

      try {
        await deleteVersion(versionId);
        finishTransactionSuccess('Version deleted successfully.');
        setVersionActionResult('Version deleted successfully.');
      } catch (err) {
        setError(finishTransactionError(err, 'Failed to delete playlist version.'));
      } finally {
        setVersionActionBusy(null);
      }
    },
    [
      beginTransaction,
      deleteVersion,
      finishTransactionError,
      finishTransactionSuccess,
      playlist,
      versionActionBusy,
    ],
  );

  const handlePutOnAir = useCallback(
    async (versionId: string) => {
      if (!playlist || versionActionBusy) return;

      setVersionActionBusy(`on-air:${versionId}`);
      setVersionActionResult(null);
      setError(null);
      beginTransaction('Put on Air', 'Use this version as the default rotation');

      try {
        await saveStation({
          defaultRotationPlaylistId: playlist.playlistId,
          defaultRotationPlaylistVersionId: versionId,
        });
        const message =
          'This version is now the default rotation. Listeners hear it once the change has spread.';
        finishTransactionSuccess(message);
        setVersionActionResult(message);
        setPublishResult(null);
      } catch (err) {
        setError(finishTransactionError(err, 'Failed to put this version on air.'));
      } finally {
        setVersionActionBusy(null);
      }
    },
    [
      beginTransaction,
      finishTransactionError,
      finishTransactionSuccess,
      playlist,
      saveStation,
      versionActionBusy,
    ],
  );

  const handleRestoreVersion = useCallback(
    async (versionId: string) => {
      if (!playlist || versionActionBusy) return;

      setVersionActionBusy(`restore:${versionId}`);
      setVersionActionResult(null);
      setError(null);
      beginTransaction('Restore Playlist Version', 'Restore version as latest');

      try {
        await restoreVersionAsLatest(playlist.playlistId, versionId);
        finishTransactionSuccess('Version restored as latest.');
        setVersionActionResult('Version restored as latest.');
      } catch (err) {
        setError(finishTransactionError(err, 'Failed to restore playlist version.'));
      } finally {
        setVersionActionBusy(null);
      }
    },
    [
      beginTransaction,
      finishTransactionError,
      finishTransactionSuccess,
      playlist,
      restoreVersionAsLatest,
      versionActionBusy,
    ],
  );

  if (plLoading || !draftInitialized) {
    return (
      <PageShell title="Playlist Editor">
        <LoadingState message="Loading playlist…" />
      </PageShell>
    );
  }

  if (plError && !plLoaded) {
    return (
      <PageShell title="Playlist Editor">
        <ErrorState
          message="Failed to load playlist."
          detail={plError}
          onRetry={refreshPlaylists}
        />
      </PageShell>
    );
  }

  if (!playlist) {
    return (
      <PageShell title="Playlist Editor">
        <ErrorState message="Playlist not found." onRetry={() => navigate('/admin/playlists')} />
      </PageShell>
    );
  }

  return (
    <PageShell title={`Playlist: ${playlist.title}`}>
      <div className="playlist-editor">
        <div className="playlist-editor__header">
          {editingMeta ? (
            <div className="playlist-editor__meta-form">
              <label className="form-field">
                Title
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </label>
              <label className="form-field">
                Description
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={2}
                />
              </label>
              <PlaylistCoverField
                playlist={playlist}
                trackCover={trackCover}
                onSave={(upload) => setPlaylistCover(playlist.playlistId, upload)}
              />
              <label className="form-field">
                Visibility
                <select
                  value={editVisibility}
                  onChange={(e) => setEditVisibility(e.target.value as 'public' | 'private')}
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                </select>
              </label>
              <div className="form-actions">
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => setEditingMeta(false)}
                >
                  Cancel
                </button>
                <button
                  className="button button--primary"
                  type="button"
                  onClick={handleSaveMeta}
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <Spinner /> Saving
                    </>
                  ) : (
                    'Save'
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="playlist-editor__meta-display">
              <PlaylistCoverImage
                playlist={playlist}
                trackCover={trackCover}
                className="playlist-editor__cover"
                alt={`${playlist.title} cover`}
                placeholder={
                  <div
                    className="playlist-editor__cover playlist-list-item__cover-placeholder"
                    aria-hidden="true"
                  >
                    <span className="signal-cover__core" />
                  </div>
                }
              />
              <div className="playlist-editor__meta-text">
                <h2>{playlist.title}</h2>
                {playlist.description && <p>{playlist.description}</p>}
                <span
                  className={`playlist-editor__visibility playlist-editor__visibility--${playlist.visibility}`}
                >
                  {playlist.visibility}
                </span>
                {latestVersion && (
                  <span className="playlist-editor__version-info">
                    Latest: v{latestVersion.versionNumber}
                  </span>
                )}
              </div>
              <div className="playlist-editor__header-actions">
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => setEditingMeta(true)}
                >
                  Edit Info
                </button>
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={handleDuplicate}
                >
                  Duplicate
                </button>
                <DeletePlaylistButton
                  playlistTitle={playlist.title}
                  label="Delete Playlist"
                  explanation={
                    <>
                      <p>
                        {versions.length === 1
                          ? 'The playlist and its published version are'
                          : `The playlist and all ${versions.length} published versions are`}{' '}
                        removed from the station in one update that Hub approves. The tracks stay in
                        the library.
                      </p>
                      <p className="form-field__hint">
                        A playlist on air, in the schedule or used for jingles cannot be deleted;
                        change those first.
                      </p>
                    </>
                  }
                  onDelete={() => deletePlaylist(playlist.playlistId)}
                  onDeleted={() => navigate('/admin/playlists')}
                  disabled={publishing || versionActionBusy !== null}
                />
              </div>
            </div>
          )}
        </div>

        {error && <p className="form-error">{error}</p>}
        {publishResult && <p className="form-success">{publishResult}</p>}
        {publishResult &&
          station &&
          latestVersion &&
          latestVersion.versionId !== station.defaultRotationPlaylistVersionId && (
            <p className="form-hint">
              The station does not play a new version by itself. Press Put on Air under Published
              Versions to make it the default rotation, or choose it for a scheduled program.
            </p>
          )}
        <p className="form-hint">
          The default rotation is always shuffled, and songs of the same artist are kept apart when
          possible. A scheduled program can keep the order below.
        </p>

        <div className="playlist-editor__stats">
          <span>{draftTracks.length} tracks</span>
          <span>Total: {formatDurationMs(totalDurationMs)}</span>
          {!publishableCheck.publishable && (
            <span className="playlist-editor__stats-warning">{publishableCheck.reason}</span>
          )}
          {isDirty && <span className="playlist-editor__stats-dirty">Unsaved draft</span>}
        </div>

        <div className="playlist-editor__actions">
          <button
            className="button button--secondary"
            type="button"
            onClick={() => setShowAddTracks(!showAddTracks)}
          >
            {showAddTracks ? 'Close' : 'Add Tracks'}
          </button>
          <button className="button button--secondary" type="button" onClick={handleShuffleDraft}>
            Shuffle
          </button>
          <button className="button button--secondary" type="button" onClick={handleRotateDraft}>
            Rotate Start
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={handlePublish}
            disabled={publishing || !publishableCheck.publishable}
          >
            {publishing ? (
              <>
                <Spinner /> Publishing
              </>
            ) : (
              `Publish Version ${(latestVersion?.versionNumber ?? 0) + 1}`
            )}
          </button>
        </div>

        <div
          className={`playlist-editor__workspace${
            showAddTracks ? ' playlist-editor__workspace--adding' : ''
          }`}
        >
          {showAddTracks && (
            <AddTracksPanel
              libraryTracks={libraryTracks}
              draftTracks={draftTracks}
              onAdd={handleAddTrack}
              onAddMany={handleAddTracks}
              latestVersion={latestVersion}
            />
          )}

          <div className="playlist-editor__track-list">
            {showAddTracks && (
              <h3 className="playlist-editor__track-list-title">
                In this playlist · {draftTracks.length} tracks · {formatDurationMs(totalDurationMs)}
              </h3>
            )}
            {draftTracks.length === 0 ? (
              <p className="playlist-editor__empty">
                No tracks in this playlist yet. Add them from the station library.
              </p>
            ) : (
              draftTracks.map((dt, index) => (
                <div
                  key={dt.trackId}
                  className={`playlist-editor__track-item ${dragIndex === index ? 'playlist-editor__track-item--dragging' : ''}`}
                  draggable
                  onDragStart={() => handleDragStart(index)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    handleDragOver(index);
                  }}
                  onDragEnd={handleDragEnd}
                >
                  <span className="playlist-editor__drag-handle" aria-hidden="true">
                    ⠿
                  </span>
                  <span className="playlist-editor__track-num">{index + 1}</span>
                  <div className="playlist-editor__track-info">
                    <strong>
                      <TrackPrimaryLine track={dt} />
                    </strong>
                  </div>
                  <span className="playlist-editor__track-duration">
                    {formatDurationMs(dt.durationMs)}
                  </span>
                  <button
                    className="button button--secondary playlist-editor__remove-btn"
                    type="button"
                    onClick={() => handleRemoveTrack(dt.trackId)}
                    title="Remove from playlist"
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {versions.length > 0 && (
          <PlaylistVersionList
            versions={versions}
            latestVersionId={playlist.latestVersionId}
            defaultRotationVersionId={station?.defaultRotationPlaylistVersionId}
            references={versionReferences}
            scheduleLoaded={scheduleLoaded}
            busy={versionActionBusy}
            result={versionActionResult}
            onRestore={handleRestoreVersion}
            onDelete={handleDeleteVersion}
            onPutOnAir={station ? handlePutOnAir : undefined}
          />
        )}
      </div>
      {transaction ? (
        <QdnTransactionFlow
          title={transactionTitle}
          state={transaction}
          onClose={() => setTransaction(null)}
        />
      ) : null}
    </PageShell>
  );
}
