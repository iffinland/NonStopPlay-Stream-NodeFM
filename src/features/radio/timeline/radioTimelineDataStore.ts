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
import { canApplyTimelineUpdate } from './timelineUpdate';
import type { TimelineInput } from './timelineTypes';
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

/**
 * Read everything the timeline needs. Versions are immutable, and the
 * metadata of a track in use rarely matters within one session, so records
 * from `previous` are not read again.
 */
async function buildTimelineData(
  station: Station,
  publisherName: string,
  previous: RadioTimelineData | null = null,
): Promise<RadioTimelineData> {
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
      const known = previous?.playlistVersions[versionId];
      if (known) return known;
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
  for (const jingle of station.jingles?.tracks ?? []) {
    trackIds.add(jingle.trackId);
  }

  const orderedTrackIds = [...trackIds];
  const trackResults = await mapWithConcurrency(
    orderedTrackIds,
    RECORD_FETCH_CONCURRENCY,
    async (trackId) => {
      const known = previous?.tracks[trackId];
      if (known) return known;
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

  return {
    station,
    scheduleEvents,
    playlistVersions,
    dynamicOccurrences,
    tracks,
    unavailableTrackIds,
    unavailablePlaylistVersionIds,
  };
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
    const data = await buildTimelineData(station, publisherName);

    if (epoch !== dataEpoch || dataLoadKey !== targetKey) {
      return;
    }

    timelineData = data;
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

/** Newer data that waits for a moment when the listener will not notice the change. */
let pendingUpdate: { data: RadioTimelineData; sinceUtcMs: number } | null = null;
let refreshing = false;

const timelineInputOf = ({
  station,
  scheduleEvents,
  playlistVersions,
  dynamicOccurrences,
}: RadioTimelineData): TimelineInput => ({
  station,
  scheduleEvents,
  playlistVersions,
  dynamicOccurrences,
});

/**
 * Look for a changed program while the current one keeps playing. Read
 * failures are ignored: the data in use stays, and the next check follows.
 */
export async function checkForTimelineUpdate(
  readStation: () => Promise<Station | null>,
): Promise<void> {
  const current = timelineData;
  if (!current || !dataLoaded || refreshing) return;
  const epoch = dataEpoch;
  refreshing = true;

  try {
    const latest = await readStation();
    // Right after a save the node can still return the earlier document.
    const station =
      latest && latest.updatedAt > current.station.updatedAt ? latest : current.station;
    const data = await buildTimelineData(station, station.publisherName, current);

    if (epoch !== dataEpoch || timelineData !== current) return;
    if (!data.playlistVersions[station.defaultRotationPlaylistVersionId]) return;

    pendingUpdate =
      JSON.stringify(data) === JSON.stringify(current)
        ? null
        : { data, sinceUtcMs: pendingUpdate?.sinceUtcMs ?? getNowUtcMs() };
  } catch {
    // Keep the working program.
  } finally {
    refreshing = false;
  }
}

/** Start using the newer data when possible; returns it when that happened. */
export function applyTimelineUpdate(nowUtcMs: number = getNowUtcMs()): RadioTimelineData | null {
  if (!pendingUpdate || !timelineData) return null;
  const { data, sinceUtcMs } = pendingUpdate;
  if (
    !canApplyTimelineUpdate(
      timelineInputOf(timelineData),
      timelineInputOf(data),
      nowUtcMs,
      sinceUtcMs,
    )
  ) {
    return null;
  }

  pendingUpdate = null;
  timelineData = data;
  dataLoadKey = dataKey(data.station, data.station.publisherName);
  notify();
  return data;
}

export function resetRadioTimelineData(): void {
  pendingUpdate = null;
  timelineData = null;
  dataLoaded = false;
  dataLoading = false;
  dataError = null;
  dataLoadKey = null;
  dataEpoch += 1;
  notify();
}
