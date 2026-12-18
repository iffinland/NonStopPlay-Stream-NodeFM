/* ============================================================
 * NodeFM Station — useTrackFiltering Hook
 *
 * Role-neutral Track discovery state. Each surface that uses this
 * hook owns an isolated filter/sort state instance.
 * ============================================================ */

import { useCallback, useMemo, useState } from 'react';
import type { Track } from '../../../types/domain';
import {
  buildTrackFilterOptions,
  buildTrackSearchIndex,
  DEFAULT_TRACK_SORT,
  EMPTY_TRACK_FILTERS,
  filterAndSortTracks,
  trackCreatedAtMs,
  type TrackAddedAt,
  type TrackFilterCriteria,
  type TrackSort,
} from '../selectors/trackFiltering';

export type UseTrackFilteringResult = {
  filters: TrackFilterCriteria;
  sort: TrackSort;
  options: ReturnType<typeof buildTrackFilterOptions>;
  visibleTracks: Track[];
  setFilter: (key: keyof TrackFilterCriteria, value: string) => void;
  setSort: (sort: TrackSort) => void;
  clearFilters: () => void;
  resetAll: () => void;
};

export type UseTrackFilteringOptions = {
  /** Sort to start with and to return to on reset. */
  initialSort?: TrackSort;
  /** When each track reached the station, for "newest". */
  addedAt?: TrackAddedAt;
};

export function useTrackFiltering(
  tracks: readonly Track[],
  settings: UseTrackFilteringOptions = {},
): UseTrackFilteringResult {
  const initialSort = settings.initialSort ?? DEFAULT_TRACK_SORT;
  const addedAt = settings.addedAt ?? trackCreatedAtMs;
  const [filters, setFilters] = useState<TrackFilterCriteria>(EMPTY_TRACK_FILTERS);
  const [sort, setSort] = useState<TrackSort>(initialSort);

  const options = useMemo(() => buildTrackFilterOptions(tracks), [tracks]);
  const searchIndex = useMemo(() => buildTrackSearchIndex(tracks), [tracks]);
  const visibleTracks = useMemo(
    () => filterAndSortTracks(tracks, filters, sort, searchIndex, addedAt),
    [addedAt, filters, searchIndex, sort, tracks],
  );

  const setFilter = useCallback((key: keyof TrackFilterCriteria, value: string) => {
    setFilters((current) => (current[key] === value ? current : { ...current, [key]: value }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({ ...EMPTY_TRACK_FILTERS });
  }, []);

  const resetAll = useCallback(() => {
    setFilters({ ...EMPTY_TRACK_FILTERS });
    setSort(initialSort);
  }, [initialSort]);

  return {
    filters,
    sort,
    options,
    visibleTracks,
    setFilter,
    setSort,
    clearFilters,
    resetAll,
  };
}
