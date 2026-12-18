/* ============================================================
 * NodeFM Station — Listener Playlist Detail Service
 *
 * Read-only reconstruction of a listener-owned published playlist
 * version. Track metadata resolves from the canonical NodeFM station
 * library even though the playlist/version resources belong to the
 * listener registered name.
 * ============================================================ */

import { fetchQdnResourceData } from '../../../qortium/qdn';
import { isConfirmedQdnNotFoundError } from '../../../qortium/qdnReadError';
import { RECORD_READ_CONCURRENCY, mapWithConcurrency } from '../../../utils/mapConcurrent';
import type { Playlist, PlaylistVersion, PlaylistVersionTrack, Track } from '../../../types/domain';
import {
  deserializePlaylistFromQdn,
  deserializePlaylistVersionFromQdn,
} from '../../playlists/services/playlistService';
import { deserializeTrackFromQdn, getTrackQdnIdentifier } from '../../tracks/services/trackService';
import {
  deserializeSubmissionFromQdn,
  getSubmissionQdnIdentifier,
  validateSubmissionStructuralIntegrity,
} from '../../listener-submissions/services/submissionService';
import { listenerSubmissionToTrack } from '../../listener-uploads/services/listenerTrackService';
import {
  getListenerPlaylistQdnIdentifier,
  getListenerPlaylistVersionQdnIdentifier,
} from './listenerPlaylistService';

export type ListenerPlaylistDetailTrack = {
  track: Track;
};

export type ListenerPlaylistDetail = {
  playlist: Playlist;
  version: PlaylistVersion;
  tracks: ListenerPlaylistDetailTrack[];
  /** Tracks the station removed since this version was published. */
  removedTrackIds: string[];
};

export type ListenerPlaylistDetailResult =
  | { status: 'ready'; detail: ListenerPlaylistDetail }
  | { status: 'not-found'; message: string }
  | { status: 'version-missing'; message: string }
  | { status: 'version-malformed'; message: string }
  | {
      status: 'tracks-unavailable';
      message: string;
      version: PlaylistVersion;
      failedTrackIds: string[];
    };

/** Read one track of a listener playlist version (a station track or the listener's own). */
export async function loadListenerVersionTrack(
  versionTrack: PlaylistVersionTrack,
  listenerName: string,
  stationPublisherName: string,
): Promise<Track> {
  const kind = versionTrack.kind ?? 'STATION_TRACK';

  if (kind === 'STATION_TRACK') {
    const payload = await fetchQdnResourceData({
      service: 'JSON',
      name: stationPublisherName,
      identifier: getTrackQdnIdentifier(versionTrack.trackId),
    });
    const track = deserializeTrackFromQdn(payload);

    if (!track || track.trackId !== versionTrack.trackId) {
      throw new Error(`Station Track could not be reconstructed: ${versionTrack.trackId}`);
    }

    return track;
  }

  if (kind === 'OWNER_TRACK') {
    const ownerName = versionTrack.ownerName?.trim() || listenerName.trim();
    if (ownerName !== listenerName.trim()) {
      throw new Error('Listener playlist references another listener-owned Track.');
    }

    const identifier = getSubmissionQdnIdentifier(versionTrack.trackId);
    const payload = await fetchQdnResourceData({
      service: 'JSON',
      name: ownerName,
      identifier,
    });
    const submission = deserializeSubmissionFromQdn(payload);

    if (!submission) {
      throw new Error(`Listener Track could not be reconstructed: ${versionTrack.trackId}`);
    }

    const structural = validateSubmissionStructuralIntegrity(submission, ownerName, identifier);
    if (!structural.ok) {
      throw new Error('Listener Track resource is malformed.');
    }

    return listenerSubmissionToTrack(submission);
  }

  throw new Error(`Unsupported playlist track kind: ${String(versionTrack.kind)}`);
}

async function loadListenerPlaylist(
  listenerName: string,
  playlistId: string,
): Promise<{ playlist: Playlist } | { status: 'not-found'; message: string }> {
  let playlist: Playlist | null = null;
  try {
    const payload = await fetchQdnResourceData({
      service: 'PLAYLIST',
      name: listenerName,
      identifier: getListenerPlaylistQdnIdentifier(playlistId),
    });
    playlist = deserializePlaylistFromQdn(payload);
  } catch {
    return {
      status: 'not-found',
      message: `Listener playlist could not be loaded: ${playlistId}`,
    };
  }

  if (!playlist || playlist.playlistId !== playlistId) {
    return { status: 'not-found', message: `Listener playlist record is invalid: ${playlistId}` };
  }

  return { playlist };
}

async function loadVersionDetail(
  listenerName: string,
  stationPublisherName: string,
  playlist: Playlist,
  versionId: string,
): Promise<ListenerPlaylistDetailResult> {
  let version: PlaylistVersion | null;
  try {
    const payload = await fetchQdnResourceData({
      service: 'JSON',
      name: listenerName,
      identifier: getListenerPlaylistVersionQdnIdentifier(versionId),
    });
    version = deserializePlaylistVersionFromQdn(payload);
  } catch {
    return {
      status: 'version-missing',
      message: `Listener playlist version could not be loaded: ${versionId}`,
    };
  }

  if (
    !version ||
    version.playlistId !== playlist.playlistId ||
    version.versionId !== versionId ||
    version.tracks.length === 0 ||
    version.totalDurationMs !== version.tracks.reduce((sum, track) => sum + track.durationMs, 0)
  ) {
    return { status: 'version-malformed', message: 'Listener playlist version is malformed.' };
  }

  const loaded = await mapWithConcurrency(version.tracks, RECORD_READ_CONCURRENCY, (versionTrack) =>
    loadListenerVersionTrack(versionTrack, listenerName, stationPublisherName).then(
      (track) => ({ track }) as const,
      (error: unknown) => ({ removed: isConfirmedQdnNotFoundError(error) }) as const,
    ),
  );
  const tracks = loaded.flatMap((entry) => ('track' in entry ? [{ track: entry.track }] : []));
  const removedTrackIds = version.tracks.flatMap(({ trackId }, index) => {
    const entry = loaded[index];
    return 'removed' in entry && entry.removed ? [trackId] : [];
  });
  const failedTrackIds = version.tracks.flatMap(({ trackId }, index) => {
    const entry = loaded[index];
    return 'removed' in entry && !entry.removed ? [trackId] : [];
  });

  // A track that was removed is gone for good; one that could not be read
  // now may load on a retry.
  if (failedTrackIds.length > 0) {
    return {
      status: 'tracks-unavailable',
      message: `${failedTrackIds.length} track(s) could not be reconstructed.`,
      version,
      failedTrackIds,
    };
  }

  return { status: 'ready', detail: { playlist, version, tracks, removedTrackIds } };
}

/** One exact version of a listener playlist, for example the submitted one. */
export async function loadListenerPlaylistVersionDetail(
  listenerName: string,
  stationPublisherName: string,
  playlistId: string,
  versionId: string,
): Promise<ListenerPlaylistDetailResult> {
  if (!listenerName || !stationPublisherName || !playlistId || !versionId) {
    return {
      status: 'not-found',
      message: 'Listener, station, playlist, and version IDs are required.',
    };
  }

  const loaded = await loadListenerPlaylist(listenerName, playlistId);
  if (!('playlist' in loaded)) return loaded;
  return loadVersionDetail(listenerName, stationPublisherName, loaded.playlist, versionId);
}

/** The latest published version of a listener playlist. */
export async function loadListenerPlaylistDetail(
  listenerName: string,
  stationPublisherName: string,
  playlistId: string,
): Promise<ListenerPlaylistDetailResult> {
  if (!listenerName || !stationPublisherName || !playlistId) {
    return { status: 'not-found', message: 'Listener, station, and playlist IDs are required.' };
  }

  const loaded = await loadListenerPlaylist(listenerName, playlistId);
  if (!('playlist' in loaded)) return loaded;
  const { playlist } = loaded;
  if (!playlist.latestVersionId) {
    return { status: 'version-missing', message: 'This playlist has no published version yet.' };
  }
  return loadVersionDetail(listenerName, stationPublisherName, playlist, playlist.latestVersionId);
}
