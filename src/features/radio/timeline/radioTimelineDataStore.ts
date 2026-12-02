/* ============================================================
 * NodeFM Station — Radio Timeline Data Store
 *
 * Loads the immutable data needed by the pure timeline engine:
 * default/scheduled playlist versions, dynamic occurrences, and
 * track metadata.
 *
 * A single unavailable record must not take the whole radio offline:
 * failed playlist versions and tracks are recorded as unavailable and
 * the pure engine/player report or skip them. Only versions the
 * timeline can still use are loaded (see selectTimelineVersionIds).
 * ============================================================ */

import type {
  DynamicProgramOccurrence,
  PlaylistVersion,
  ScheduleEvent,
  Station,
  Track,
} from '../../../types/domain';
import { fetchQdnResourceData } from '../../../qortium/qdn';
import {
  deserializePlaylistVersionFromQdn,
  getPlaylistVersionQdnIdentifier,
} from '../../playlists/services/playlistService';
import { deserializeTrackFromQdn, getTrackQdnIdentifier } from '../../tracks/services/trackService';
import { isValidPlaylistVersionRecord, parseUtcTimestampMs } from './timelineMath';
import { getNowUtcMs } from './clock';
import { loadScheduleEventsForPublisher } from '../../scheduling/services/scheduleStore';
import { loadRequestShowOccurrencesForPublisher } from '../../dynamic-programs/request-show/requestShowStore';
import { mapWithConcurrency } from '../../../utils/mapConcurrent';

export type RadioTimelineData = {
  station: Station;
  scheduleEvents: ScheduleEvent[];
  playlistVersions: Record<string, PlaylistVersion>;
  dynamicOccurrences: Record<string, DynamicProgramOccurrence>;
  tracks: Record<string, Track>;
  unavailableTrackIds: string[];
  /** Needed versions that could not be read or validated; the engine reports them. */
  unavailablePlaylistVersionIds: string[];
};

/** Concurrent QDN record reads during the radio data load. */
const RECORD_FETCH_CONCURRENCY = 8;

/** Events that ended within this window still load their version. */
export const PAST_EVENT_VERSION_MARGIN_MS = 15 * 60_000;

/**
 * Select the playlist versions the deterministic timeline can still use at
 * or after `nowUtcMs`:
 * - the station's default rotation version;
 * - every playlist event that has not ended before `nowUtcMs - margin`;
 * - the most recently ended playlist event, because the AutoDJ order after a
 *   program avoids repeating that program's final track. Omitting it would
 *   make this listener's default-rotation order differ from listeners who
 *   loaded earlier, breaking the shared broadcast position.
 *
 * Every later "most recently ended" event is one that had not ended at load
 * time, so it is already included.
 */
export function selectTimelineVersionIds(
  station: Station,
  scheduleEvents: readonly ScheduleEvent[],
  nowUtcMs: number,
  marginMs = PAST_EVENT_VERSION_MARGIN_MS,
): string[] {
  const versionIds = new Set<string>([station.defaultRotationPlaylistVersionId]);
  let latestEnded: { endUtcMs: number; event: ScheduleEvent } | null = null;

  for (const event of scheduleEvents) {
    const endUtcMs = parseUtcTimestampMs(event.endUtc);

    if (endUtcMs !== null && endUtcMs <= nowUtcMs) {
      if (!latestEnded || endUtcMs > latestEnded.endUtcMs) {
        latestEnded = { endUtcMs, event };
      }
    }

    if (event.source.type !== 'playlist') {
      continue;
    }

    // Malformed intervals are kept so the engine can still report them.
    if (endUtcMs === null || endUtcMs > nowUtcMs - marginMs) {
      versionIds.add(event.source.playlistVersionId);
    }
  }

  if (latestEnded?.event.source.type === 'playlist') {
    versionIds.add(latestEnded.event.source.playlistVersionId);
  }

  return [...versionIds];
}

type DataListener = () => void;

let timelineData: RadioTimelineData | null = null;
let dataLoaded = false;
let dataLoading = false;
let dataError: string | null = null;
let dataLoadKey: string | null = null;
let dataEpoch = 0;

const listeners = new Set<DataListener>();

function notify() {
  listeners.forEach((listener) => listener());
}

function dataKey(station: Station, publisherName: string): string {
  return [
    station.stationId,
    publisherName,
    station.defaultRotationPlaylistId,
    station.defaultRotationPlaylistVersionId,
    station.stationEpochUtc,
    station.updatedAt,
  ].join('\u0000');
}

export function subscribeToRadioTimelineData(listener: DataListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRadioTimelineData(): RadioTimelineData | null {
  return timelineData;
}

export function getRadioTimelineDataLoaded(): boolean {
  return dataLoaded;
}

export function getRadioTimelineDataLoading(): boolean {
  return dataLoading;
}

export function getRadioTimelineDataError(): string | null {
  return dataError;
}

export function getRadioTimelineDataLoadKey(): string | null {
  return dataLoadKey;
}

export function isRadioTimelineDataCurrent(station: Station, publisherName: string): boolean {
  return dataLoaded && dataLoadKey === dataKey(station, publisherName);
}

function requireVersion(value: unknown, versionId: string): PlaylistVersion {
  const version = deserializePlaylistVersionFromQdn(value);

  if (!version || version.versionId !== versionId || !isValidPlaylistVersionRecord(version)) {
    throw new Error(`Invalid or unavailable playlist version: ${versionId}`);
  }

  return version;
}

function requireTrack(value: unknown, trackId: string): Track {
  const track = deserializeTrackFromQdn(value);

  if (!track || track.trackId !== trackId) {
    throw new Error(`Invalid or unavailable track metadata: ${trackId}`);
  }

  return track;
}

async function fetchRecord(ref: {
  service: string;
  name: string;
  identifier: string;
}): Promise<unknown> {
  return fetchQdnResourceData(ref);
}

export async function loadRadioTimelineData(
  station: Station,
  publisherName: string,
): Promise<void> {
  if (dataLoaded || dataLoading) {
    return;
  }

  const targetKey = dataKey(station, publisherName);
  const epoch = dataEpoch;

  dataLoadKey = targetKey;
  dataLoading = true;
  dataError = null;
  notify();

  try {
    const playlistVersions: Record<string, PlaylistVersion> = {};
    const tracks: Record<string, Track> = {};
    const unavailableTrackIds: string[] = [];
    const unavailablePlaylistVersionIds: string[] = [];
    const dynamicOccurrences: Record<string, DynamicProgramOccurrence> = {};

    // Schedule events and Request Show occurrences are independent reads.
    const [scheduleEvents, occurrenceRecords] = await Promise.all([
      loadScheduleEventsForPublisher(publisherName),
      loadRequestShowOccurrencesForPublisher(publisherName),
    ]);
    const versionIds = selectTimelineVersionIds(station, scheduleEvents, getNowUtcMs());

    for (const occurrence of occurrenceRecords) {
      if (dynamicOccurrences[occurrence.occurrenceId]) {
        throw new Error(`Duplicate Request Show occurrence: ${occurrence.occurrenceId}`);
      }

      dynamicOccurrences[occurrence.occurrenceId] = occurrence;
    }

    // Fetch concurrently, then assemble in input order so object key order
    // and the unavailable lists stay deterministic regardless of timing.
    const versionResults = await mapWithConcurrency(
      versionIds,
      RECORD_FETCH_CONCURRENCY,
      async (versionId) => {
        try {
          const payload = await fetchRecord({
            service: 'JSON',
            name: publisherName,
            identifier: getPlaylistVersionQdnIdentifier(versionId),
          });
          return requireVersion(payload, versionId);
        } catch {
          // The engine reports `playlist-version-unavailable` (or the default
          // rotation equivalent) only if this version is actually on air.
          return null;
        }
      },
    );
    versionIds.forEach((versionId, index) => {
      const version = versionResults[index];
      if (version) playlistVersions[versionId] = version;
      else unavailablePlaylistVersionIds.push(versionId);
    });

    const trackIds = new Set<string>();
    for (const version of Object.values(playlistVersions)) {
      for (const track of version.tracks) {
        trackIds.add(track.trackId);
      }
    }
    for (const occurrence of Object.values(dynamicOccurrences)) {
      for (const track of occurrence.tracks) {
        trackIds.add(track.trackId);
      }
    }

    const orderedTrackIds = [...trackIds];
    const trackResults = await mapWithConcurrency(
      orderedTrackIds,
      RECORD_FETCH_CONCURRENCY,
      async (trackId) => {
        try {
          const payload = await fetchRecord({
            service: 'JSON',
            name: publisherName,
            identifier: getTrackQdnIdentifier(trackId),
          });
          return requireTrack(payload, trackId);
        } catch {
          // Missing, unreadable and malformed metadata are all skipped by the
          // player's deterministic fallback; the canonical timeline is unchanged.
          return null;
        }
      },
    );
    orderedTrackIds.forEach((trackId, index) => {
      const track = trackResults[index];
      if (track) tracks[trackId] = track;
      else unavailableTrackIds.push(trackId);
    });

    if (epoch !== dataEpoch || dataLoadKey !== targetKey) {
      return;
    }

    timelineData = {
      station,
      scheduleEvents,
      playlistVersions,
      dynamicOccurrences,
      tracks,
      unavailableTrackIds,
      unavailablePlaylistVersionIds,
    };
    dataLoaded = true;
  } catch (error) {
    if (epoch !== dataEpoch || dataLoadKey !== targetKey) {
      return;
    }

    dataError = error instanceof Error ? error.message : 'Failed to load radio timeline data.';
  } finally {
    if (epoch === dataEpoch) {
      dataLoading = false;
      notify();
    }
  }
}

export function resetRadioTimelineData(): void {
  timelineData = null;
  dataLoaded = false;
  dataLoading = false;
  dataError = null;
  dataLoadKey = null;
  dataEpoch += 1;
  notify();
}
