/* ============================================================
 * NodeFM Station — Station Snapshot
 *
 * Keeps the last complete radio data in localStorage, so a returning
 * listener sees and hears the station before the node has answered.
 *
 * The snapshot feeds only the radio timeline, and only until the first
 * fresh load of the session. Station ownership, administration, messages
 * and tips always use verified data from the node. Other QDN apps on the
 * same node may share this storage, so everything read back is validated.
 * ============================================================ */

import type { DynamicProgramOccurrence, PlaylistVersion, Track } from '../../../types/domain';
import { getKnownMedia, seedKnownMedia } from '../../collaboration/collaborationService';
import { deserializeDynamicProgramOccurrenceFromQdn } from '../../dynamic-programs/request-show/requestShowService';
import { deserializePlaylistVersionFromQdn } from '../../playlists/services/playlistService';
import { deserializeScheduleEventFromQdn } from '../../scheduling/services/scheduleService';
import { deserializeStationFromQdn } from '../../station/services/stationService';
import { deserializeTrackFromQdn } from '../../tracks/services/trackService';
import type { RadioTimelineData } from './radioTimelineDataStore';
import { isValidPlaylistVersionRecord } from './timelineMath';

const SNAPSHOT_VERSION = 1;
/** An older schedule is more likely to start the wrong program. */
export const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const SNAPSHOT_MAX_LENGTH = 2_000_000;

const storageKey = (publisher: string) => `nodefm.station-snapshot:${publisher}`;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validate every entry; null when any of them is not what its key says. */
function readMap<T>(
  value: unknown,
  parse: (entry: unknown) => T | null,
  idOf: (entry: T) => string,
): Record<string, T> | null {
  if (!isRecord(value)) return null;
  const result: Record<string, T> = {};
  for (const [id, entry] of Object.entries(value)) {
    const parsed = parse(entry);
    if (!parsed || idOf(parsed) !== id) return null;
    result[id] = parsed;
  }
  return result;
}

const readIds = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every((id) => typeof id === 'string') ? value : null;

function parseSnapshot(text: string, publisher: string, nowMs: number): RadioTimelineData | null {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || value.version !== SNAPSHOT_VERSION || !isRecord(value.data)) return null;
  if (typeof value.savedAt !== 'number') return null;
  const ageMs = nowMs - value.savedAt;
  if (!(ageMs >= 0 && ageMs <= SNAPSHOT_MAX_AGE_MS)) return null;

  const { data } = value;
  const station = deserializeStationFromQdn(data.station);
  const scheduleEvents = Array.isArray(data.scheduleEvents)
    ? data.scheduleEvents.map(deserializeScheduleEventFromQdn)
    : [null];
  const playlistVersions = readMap<PlaylistVersion>(
    data.playlistVersions,
    (entry) => {
      const version = deserializePlaylistVersionFromQdn(entry);
      return version && isValidPlaylistVersionRecord(version) ? version : null;
    },
    (entry) => entry.versionId,
  );
  const dynamicOccurrences = readMap<DynamicProgramOccurrence>(
    data.dynamicOccurrences,
    deserializeDynamicProgramOccurrenceFromQdn,
    (entry) => entry.occurrenceId,
  );
  const tracks = readMap<Track>(data.tracks, deserializeTrackFromQdn, (entry) => entry.trackId);
  const unavailableTrackIds = readIds(data.unavailableTrackIds);
  const unavailablePlaylistVersionIds = readIds(data.unavailablePlaylistVersionIds);

  if (
    !station ||
    station.publisherName !== publisher ||
    !playlistVersions ||
    !dynamicOccurrences ||
    !tracks ||
    !unavailableTrackIds ||
    !unavailablePlaylistVersionIds
  ) {
    return null;
  }

  const events = scheduleEvents.filter((event) => event !== null);
  if (events.length !== scheduleEvents.length) return null;

  seedKnownMedia(value.media);
  return {
    station,
    scheduleEvents: events,
    playlistVersions,
    dynamicOccurrences,
    tracks,
    unavailableTrackIds,
    unavailablePlaylistVersionIds,
  };
}

// undefined: not read yet. null: none, or already replaced by fresh data.
let startupSnapshot: RadioTimelineData | null | undefined;

/** The stored station from an earlier visit, until fresh data was loaded. */
export function getStartupSnapshot(publisher: string): RadioTimelineData | null {
  if (startupSnapshot !== undefined) return startupSnapshot;
  startupSnapshot = null;
  try {
    const text = storage()?.getItem(storageKey(publisher));
    if (text) startupSnapshot = parseSnapshot(text, publisher, Date.now());
  } catch {
    // Unreadable or damaged: start without it.
  }
  return startupSnapshot;
}

/** Fresh data was loaded: stop using the startup snapshot and store the new one. */
export function replaceStationSnapshot(publisher: string, data: RadioTimelineData): void {
  startupSnapshot = null;
  // Keep the earlier, better snapshot when this load was not complete.
  if (data.unavailablePlaylistVersionIds.length > 0 || Object.keys(data.tracks).length === 0) {
    return;
  }

  try {
    const refs = Object.values(data.tracks).flatMap((track) =>
      track.cover ? [track.audio, track.cover] : [track.audio],
    );
    const text = JSON.stringify({
      version: SNAPSHOT_VERSION,
      savedAt: Date.now(),
      data,
      media: getKnownMedia(refs),
    });
    if (text.length <= SNAPSHOT_MAX_LENGTH) storage()?.setItem(storageKey(publisher), text);
    else storage()?.removeItem(storageKey(publisher));
  } catch {
    // Storage is full or blocked; the next visit loads from the node.
  }
}

/** The publisher has no station any more. */
export function clearStationSnapshot(publisher: string): void {
  startupSnapshot = null;
  try {
    storage()?.removeItem(storageKey(publisher));
  } catch {
    // Nothing to clear.
  }
}

/** Test helper: behave like a newly opened app. */
export function resetStartupSnapshot(): void {
  startupSnapshot = undefined;
}
