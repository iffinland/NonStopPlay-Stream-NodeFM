/* ============================================================
 * NodeFM Station — useRadioTimeline
 *
 * Combines loaded timeline data with the pure engine to produce
 * live state and enriched upcoming items. This hook does not
 * control the audio element.
 * ============================================================ */

import { useEffect, useMemo, useRef } from 'react';
import type { PlaylistVersionTrack, ScheduleEvent, Station, Track } from '../../../types/domain';
import {
  getRecentTracks,
  getUpcomingTracks,
  resolvePlaybackTrackOrder,
  resolveLiveState,
  type LiveState,
  type RecentTrack,
  type TimelineInput,
  type TimelineResult,
  type UpcomingTrack,
} from '../timeline';
import { useStation } from '../../station';
import { getCanonicalNodeFmAppIdentity } from '../../../qortium/navigation';
import { getStartupSnapshot } from '../timeline/stationSnapshot';
import { useNowUtcMs } from './useNowUtcMs';
import { useRadioTimelineData } from './useRadioTimelineData';
import type { LivePlaybackCandidate } from '../player/livePlaybackFallback';

export type UpcomingTrackWithMetadata = UpcomingTrack & {
  title?: string;
  artist?: string;
  durationMs: number;
  track?: Track;
  /** Station jingles are played, but not listed for the listener. */
  isJingle: boolean;
};

export type RecentTrackWithMetadata = RecentTrack & { track: Track };

export type UseRadioTimelineResult = {
  /** Station behind the timeline; from an earlier visit until verified. Display only. */
  displayStation: Station | null;
  stationLoaded: boolean;
  stationLoading: boolean;
  stationError: string | null;
  dataLoaded: boolean;
  dataLoading: boolean;
  dataError: string | null;
  nowUtcMs: number;
  liveResult: TimelineResult;
  currentTrack: Track | null;
  liveState: LiveState | null;
  playbackCandidates: LivePlaybackCandidate[];
  missingTrackIds: string[];
  upcoming: UpcomingTrackWithMetadata[];
  /** Songs that were on air before the current track, newest first. */
  recent: RecentTrackWithMetadata[];
  /** Every loaded song, for the filler while live audio downloads. */
  stationTracks: readonly Track[];
  upcomingResult: ReturnType<typeof getUpcomingTracks>;
  scheduleEvents: ScheduleEvent[];
  refreshData: () => Promise<void>;
};

export const LISTED_TRACK_COUNT = 5;
/** Up to every second track can be a jingle. */
const COUNT_WITH_JINGLES = LISTED_TRACK_COUNT * 2 + 1;
const EMPTY_IDS: string[] = [];
const EMPTY_TRACKS: readonly Track[] = [];
const EMPTY_EVENTS: ScheduleEvent[] = [];
const EMPTY_CANDIDATES: LivePlaybackCandidate[] = [];

export function useRadioTimeline(nowOverride?: number): UseRadioTimelineResult {
  const {
    station,
    loaded: stationLoaded,
    loading: stationLoading,
    error: stationError,
  } = useStation();
  const dataState = useRadioTimelineData();
  // Until the node has answered, continue from the last visit.
  const snapshot =
    dataState.data || (stationLoaded && !station)
      ? null
      : getStartupSnapshot(getCanonicalNodeFmAppIdentity().name);
  const timelineData = dataState.data ?? snapshot;
  const timelineStation = snapshot?.station ?? station;
  const nextChangeUtcMsRef = useRef<number | null>(null);
  const clockNow = useNowUtcMs(1_000, nextChangeUtcMsRef);
  const nowUtcMs = nowOverride ?? clockNow;

  const timelineInput: TimelineInput = useMemo(
    () => ({
      station: timelineStation,
      scheduleEvents: timelineData?.scheduleEvents ?? [],
      playlistVersions: timelineData?.playlistVersions ?? {},
      dynamicOccurrences: timelineData?.dynamicOccurrences ?? {},
    }),
    [timelineStation, timelineData],
  );

  const jingles = timelineStation?.jingles;
  const jingleIds = useMemo(
    () => new Set(jingles?.tracks.map((track) => track.trackId)),
    [jingles],
  );
  const listedCount = jingles ? COUNT_WITH_JINGLES : LISTED_TRACK_COUNT;

  const liveResult = useMemo(
    () => resolveLiveState(nowUtcMs, timelineInput),
    [nowUtcMs, timelineInput],
  );

  const playbackOrderResult = useMemo(
    () => resolvePlaybackTrackOrder(nowUtcMs, timelineInput),
    [nowUtcMs, timelineInput],
  );

  const upcomingResult = useMemo(
    () => getUpcomingTracks(nowUtcMs, listedCount, timelineInput),
    [nowUtcMs, listedCount, timelineInput],
  );

  const nextChangeUtcMs =
    upcomingResult.status === 'ready'
      ? (upcomingResult.tracks[0]?.expectedStartUtcMs ?? null)
      : null;
  useEffect(() => {
    nextChangeUtcMsRef.current = nextChangeUtcMs;
  }, [nextChangeUtcMs]);

  const liveState = liveResult.status === 'ready' ? liveResult.live : null;
  const currentTrack =
    liveState && timelineData?.tracks[liveState.trackId]
      ? timelineData.tracks[liveState.trackId]
      : null;

  // Derive candidates from the order's stable parts (B-07). The engine keeps
  // one playback-order array per source, so these change only on a real
  // source, loop or data transition, not on every clock tick.
  const order = playbackOrderResult.status === 'ready' ? playbackOrderResult.order : null;
  const orderTracks = order?.tracks ?? null;
  const orderSourceStartUtcMs = order?.source.sourceStartUtcMs ?? 0;
  const orderLoopIndex = order?.currentLoopIndex ?? 0;
  const orderTotalDurationMs = order?.totalDurationMs ?? 0;

  const playbackCandidates = useMemo(() => {
    if (!orderTracks || !timelineData) {
      return EMPTY_CANDIDATES;
    }

    const cycleStartUtcMs = orderSourceStartUtcMs + orderLoopIndex * orderTotalDurationMs;
    let cursorUtcMs = cycleStartUtcMs;

    return orderTracks.map((track: PlaylistVersionTrack, index: number) => {
      const trackStartUtcMs = cursorUtcMs;
      const trackEndUtcMs = cursorUtcMs + track.durationMs;
      cursorUtcMs = trackEndUtcMs;

      return {
        trackId: track.trackId,
        durationMs: track.durationMs,
        metadata: timelineData.tracks[track.trackId] ?? null,
        trackIndex: index,
        trackStartUtcMs,
        trackEndUtcMs,
      };
    });
  }, [orderTracks, orderSourceStartUtcMs, orderLoopIndex, orderTotalDurationMs, timelineData]);

  const upcoming = useMemo(() => {
    if (upcomingResult.status !== 'ready') {
      return [];
    }

    return upcomingResult.tracks.map((item) => {
      const track = timelineData?.tracks[item.trackId];
      const isUnavailable = timelineData?.unavailableTrackIds.includes(item.trackId) ?? false;

      return {
        ...item,
        title: track?.title ?? (isUnavailable ? 'Unavailable track' : undefined),
        artist: track?.artist,
        track,
        durationMs: item.durationMs,
        isJingle: jingleIds.has(item.trackId),
      };
    });
  }, [upcomingResult, timelineData, jingleIds]);

  const liveTrackStartUtcMs = liveState?.trackStartUtcMs;
  const recent = useMemo(() => {
    if (liveTrackStartUtcMs === undefined || !timelineData) return [];
    return getRecentTracks(liveTrackStartUtcMs, listedCount, timelineInput)
      .flatMap((item) => {
        const track = timelineData.tracks[item.trackId];
        return track && !jingleIds.has(item.trackId) ? [{ ...item, track }] : [];
      })
      .slice(0, LISTED_TRACK_COUNT);
  }, [liveTrackStartUtcMs, listedCount, timelineInput, timelineData, jingleIds]);

  const stationTracks = useMemo(
    () =>
      timelineData
        ? Object.values(timelineData.tracks).filter((track) => !jingleIds.has(track.trackId))
        : EMPTY_TRACKS,
    [timelineData, jingleIds],
  );
  const missingTrackIds = timelineData?.unavailableTrackIds ?? EMPTY_IDS;
  const scheduleEvents = timelineData?.scheduleEvents ?? EMPTY_EVENTS;

  // One stable result object per actual change, so the live-radio timeline
  // context does not change on every player progress tick (B-06).
  return useMemo(
    () => ({
      stationLoaded,
      displayStation: timelineStation,
      stationLoading: stationLoading && !snapshot,
      stationError,
      dataLoaded: dataState.loaded,
      dataLoading: dataState.loading && !snapshot,
      dataError: dataState.error,
      nowUtcMs,
      liveResult,
      currentTrack,
      liveState,
      playbackCandidates,
      missingTrackIds,
      upcoming,
      recent,
      stationTracks,
      upcomingResult,
      scheduleEvents,
      refreshData: dataState.refresh,
    }),
    [
      stationLoaded,
      timelineStation,
      snapshot,
      stationLoading,
      stationError,
      dataState.loaded,
      dataState.loading,
      dataState.error,
      dataState.refresh,
      nowUtcMs,
      liveResult,
      currentTrack,
      liveState,
      playbackCandidates,
      missingTrackIds,
      upcoming,
      recent,
      stationTracks,
      upcomingResult,
      scheduleEvents,
    ],
  );
}
