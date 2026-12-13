/* ============================================================
 * NodeFM Station — Add Library Tracks to a Playlist
 *
 * Separate from the editor, so dragging or typing there does not render the
 * whole library again.
 * ============================================================ */

import { memo, useMemo } from 'react';
import type { Track } from '../../../types/domain';
import { formatDurationMs } from '../../../utils/duration';
import { PaginationControls, paginateItems, usePagination } from '../../pagination';
import {
  TrackFilterBar,
  TrackMetadataLine,
  TrackPrimaryLine,
  useTrackFiltering,
} from '../../tracks';

type AddTracksPanelProps = {
  libraryTracks: Track[];
  draftTracks: ReadonlyArray<{ trackId: string }>;
  onAdd: (track: Track) => void;
};

export const AddTracksPanel = memo(function AddTracksPanel({
  libraryTracks,
  draftTracks,
  onAdd,
}: AddTracksPanelProps) {
  const filtering = useTrackFiltering(libraryTracks);
  const pagination = usePagination(filtering.visibleTracks.length);
  const addedIds = useMemo(() => new Set(draftTracks.map((track) => track.trackId)), [draftTracks]);
  const pageTracks = paginateItems(
    filtering.visibleTracks,
    pagination.pageIndex,
    pagination.pageSize,
  );

  return (
    <div className="playlist-editor__add-panel">
      <h3>Library Tracks</h3>
      {libraryTracks.length === 0 ? (
        <p>No tracks in library. Upload or add QDN audio first.</p>
      ) : (
        <>
          <TrackFilterBar
            filters={filtering.filters}
            sort={filtering.sort}
            options={filtering.options}
            resultCount={filtering.visibleTracks.length}
            totalCount={libraryTracks.length}
            onFilterChange={filtering.setFilter}
            onSortChange={filtering.setSort}
            onClearFilters={filtering.clearFilters}
          />
          {filtering.visibleTracks.length === 0 ? (
            <p className="playlist-editor__empty">
              No library tracks match the current search or filters.
            </p>
          ) : (
            <>
              <div className="playlist-editor__library-list">
                {pageTracks.map((track) => {
                  const alreadyAdded = addedIds.has(track.trackId);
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
                totalItems={filtering.visibleTracks.length}
                pageIndex={pagination.pageIndex}
                pageSize={pagination.pageSize}
                onPageChange={pagination.setPageIndex}
                onPageSizeChange={pagination.setPageSize}
              />
            </>
          )}
        </>
      )}
    </div>
  );
});
