/* ============================================================
 * NodeFM Station — Add Library Tracks to a Playlist
 *
 * Separate from the editor, so dragging or typing there does not render the
 * whole library again.
 * ============================================================ */

import { memo, useMemo, useState } from 'react';
import type { Track } from '../../../types/domain';
import { formatDurationMs } from '../../../utils/duration';
import { Modal } from '../../../components/Modal';
import { getTrackAddedAtMs } from '../../library/services/libraryService';
import { PaginationControls, paginateItems, usePagination } from '../../pagination';
import {
  TrackFilterBar,
  TrackMetadataLine,
  TrackPrimaryLine,
  useTrackFiltering,
} from '../../tracks';
import { addedAfterMs, selectAddableTracks, type AddedWithin } from '../addTracksFilter';

type AddTracksPanelProps = {
  libraryTracks: Track[];
  draftTracks: ReadonlyArray<{ trackId: string }>;
  onAdd: (track: Track) => void;
  /** Adds several tracks in the order given. */
  onAddMany: (tracks: Track[]) => void;
  /** The playlist's latest published version, for "Since vN". */
  latestVersion?: { versionNumber: number; createdAt: string };
};

export const AddTracksPanel = memo(function AddTracksPanel({
  libraryTracks,
  draftTracks,
  onAdd,
  onAddMany,
  latestVersion,
}: AddTracksPanelProps) {
  const filtering = useTrackFiltering(libraryTracks, {
    initialSort: 'newest',
    addedAt: getTrackAddedAtMs,
  });
  const [hideInPlaylist, setHideInPlaylist] = useState(true);
  const [addedWithin, setAddedWithin] = useState<AddedWithin>('all');
  // A time window starts when it is chosen, so the list does not shift while
  // the editor stays open.
  const [chosenAtMs, setChosenAtMs] = useState(0);
  const [confirming, setConfirming] = useState(false);

  const inPlaylist = useMemo(
    () => new Set(draftTracks.map((track) => track.trackId)),
    [draftTracks],
  );
  const versionMs = latestVersion ? Date.parse(latestVersion.createdAt) : NaN;
  const sinceVersionMs = Number.isFinite(versionMs) ? versionMs : null;
  const addedAfter = addedAfterMs(addedWithin, chosenAtMs, sinceVersionMs);

  const shownTracks = useMemo(
    () =>
      selectAddableTracks(filtering.visibleTracks, {
        inPlaylist,
        hideInPlaylist,
        addedAfter,
        addedAt: getTrackAddedAtMs,
      }),
    [addedAfter, filtering.visibleTracks, hideInPlaylist, inPlaylist],
  );
  const notInPlaylist = useMemo(
    () => shownTracks.filter((track) => !inPlaylist.has(track.trackId)),
    [inPlaylist, shownTracks],
  );

  const pagination = usePagination(shownTracks.length);
  const pageTracks = paginateItems(shownTracks, pagination.pageIndex, pagination.pageSize);

  const chooseAddedWithin = (value: AddedWithin) => {
    setChosenAtMs(Date.now());
    setAddedWithin(value);
    pagination.setPageIndex(0);
  };

  const addAll = () => {
    onAddMany(notInPlaylist);
    setConfirming(false);
  };

  const countLabel = notInPlaylist.length === 1 ? '1 track' : `${notInPlaylist.length} tracks`;

  return (
    <div className="playlist-editor__add-panel">
      <h3>Library Tracks</h3>
      {libraryTracks.length === 0 ? (
        <p>No tracks in library. Upload or add QDN audio first.</p>
      ) : (
        <>
          <div className="add-tracks__quick" role="group" aria-label="Find tracks to add">
            <label className="add-tracks__toggle">
              <input
                type="checkbox"
                checked={hideInPlaylist}
                onChange={(event) => {
                  setHideInPlaylist(event.target.checked);
                  pagination.setPageIndex(0);
                }}
              />
              Hide tracks already in this playlist
            </label>
            <label className="add-tracks__added">
              <span>Added to station</span>
              <select
                value={addedWithin}
                onChange={(event) => chooseAddedWithin(event.target.value as AddedWithin)}
              >
                <option value="all">Any time</option>
                {latestVersion && sinceVersionMs !== null && (
                  <option value="since-version">
                    {`Since v${latestVersion.versionNumber} (${new Date(sinceVersionMs).toLocaleDateString()})`}
                  </option>
                )}
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </label>
            <span className="add-tracks__count" aria-live="polite">
              {countLabel} not in this playlist
            </span>
            <button
              className="button button--primary"
              type="button"
              disabled={notInPlaylist.length === 0}
              onClick={() => setConfirming(true)}
            >
              Add all {notInPlaylist.length}
            </button>
          </div>
          <TrackFilterBar
            filters={filtering.filters}
            sort={filtering.sort}
            options={filtering.options}
            resultCount={shownTracks.length}
            totalCount={libraryTracks.length}
            onFilterChange={filtering.setFilter}
            onSortChange={filtering.setSort}
            onClearFilters={filtering.clearFilters}
          />
          {shownTracks.length === 0 ? (
            <p className="playlist-editor__empty">
              {filtering.visibleTracks.length > 0
                ? 'Every matching track is already in this playlist or was added earlier.'
                : 'No library tracks match the current search or filters.'}
            </p>
          ) : (
            <>
              <div className="playlist-editor__library-list">
                {pageTracks.map((track) => {
                  const alreadyAdded = inPlaylist.has(track.trackId);
                  return (
                    <div key={track.trackId} className="playlist-editor__library-item">
                      <div className="playlist-editor__library-item-main">
                        <TrackPrimaryLine
                          track={track}
                          className="playlist-editor__library-item-title"
                        />
                        <TrackMetadataLine
                          track={track}
                          className="playlist-editor__library-item-taxonomy"
                        />
                      </div>
                      <span className="playlist-editor__library-item-duration">
                        {formatDurationMs(track.durationMs)}
                      </span>
                      <button
                        className="button button--secondary"
                        type="button"
                        onClick={() => onAdd(track)}
                        disabled={alreadyAdded}
                      >
                        {alreadyAdded ? 'Added' : 'Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
              <PaginationControls
                totalItems={shownTracks.length}
                pageIndex={pagination.pageIndex}
                pageSize={pagination.pageSize}
                onPageChange={pagination.setPageIndex}
                onPageSizeChange={pagination.setPageSize}
              />
            </>
          )}
        </>
      )}
      {confirming && (
        <Modal title="Add tracks" onClose={() => setConfirming(false)}>
          <p>
            Add {countLabel} to the end of this playlist? They go into the draft; publish a version
            to keep them.
          </p>
          <div className="form-actions">
            <button
              className="button button--secondary"
              type="button"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
            <button className="button button--primary" type="button" onClick={addAll}>
              Add {countLabel}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
});
