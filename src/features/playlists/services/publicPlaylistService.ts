/* ============================================================
 * NodeFM Station — Public Playlist Discovery and Playback Data
 *
 * Read-only public station playlist browsing and canonical
 * immutable version reconstruction. This service owns QDN
 * lookup/deserialization for public playlists; UI components
 * consume typed results instead of raw bridge calls.
 * ============================================================ */

import { fetchQdnResourceData, searchQdnResources } from '../../../qortium/qdn';
import { searchAllQdnResources } from '../../../qortium/searchAll';
import {
  RECORD_READ_CONCURRENCY,
  mapWithConcurrency,
  readAhead,
} from '../../../utils/mapConcurrent';
import type { Playlist, PlaylistVersion, PlaylistVersionTrack, Track } from '../../../types/domain';
import {
  deserializePlaylistFromQdn,
  deserializePlaylistVersionFromQdn,
  getPlaylistQdnIdentifier,
  getPlaylistVersionQdnIdentifier,
} from './playlistService';
import { deserializeTrackFromQdn, getTrackQdnIdentifier } from '../../tracks/services/trackService';
import {
  getQdnResourceReadErrorCode,
  isBlockedQdnNameError,
  isConfirmedQdnNotFoundError,
} from '../../../qortium/qdnReadError';
import {
  getListenerPlaylistVersionQdnIdentifier,
  LISTENER_PLAYLIST_IDENTIFIER_PREFIX,
} from '../../listener-playlists/services/listenerPlaylistService';
import {
  loadListenerPlaylistDetail,
  loadListenerVersionTrack,
} from '../../listener-playlists/services/listenerPlaylistDetailService';

const PLAYLIST_SERVICE = 'PLAYLIST';
const VERSION_SERVICE = 'JSON';
const TRACK_SERVICE = 'JSON';
const PLAYLIST_IDENTIFIER_PREFIX = 'nodefm-playlist-';

export type PublicPlaylistVersionStatus = 'ready' | 'missing' | 'malformed';

export type PublicPlaylistDiagnosticCode =
  'MALFORMED_RESOURCE' | 'RESOURCE_UNAVAILABLE' | 'RESOURCE_NOT_FOUND' | 'VERSION_DEGRADED';

export type PublicPlaylistDiagnostic = {
  qdnIdentifier: string;
  code: PublicPlaylistDiagnosticCode;
  detail: string;
};

export type PublicPlaylistLoadResult = {
  status: 'complete' | 'incomplete';
  playlists: PublicPlaylist[];
  diagnostics: PublicPlaylistDiagnostic[];
};

export type PublicPlaylist = Playlist & {
  publisherName: string;
  qdnIdentifier: string;
  kind: 'station' | 'listener';
  trackCount: number;
  totalDurationMs: number;
  versionStatus: PublicPlaylistVersionStatus;
  versionError?: string;
  /** The latest version's tracks, when it loaded; used to find a cover. */
  versionTracks?: PlaylistVersionTrack[];
};

export type PublicPlaylistTrack = {
  track: Track;
};

export type PublicPlaylistDetail = {
  playlist: Playlist;
  publisherName: string;
  version: PlaylistVersion;
  tracks: PublicPlaylistTrack[];
  /** Tracks the station removed since this version was published. */
  removedTrackIds: string[];
};

export type PublicPlaylistDetailResult =
  | {
      status: 'ready';
      detail: PublicPlaylistDetail;
    }
  | {
      status: 'not-found';
      message: string;
    }
  | {
      status: 'private';
      message: string;
      playlist?: Playlist;
      publisherName: string;
    }
  | {
      status: 'invalid-playlist';
      message: string;
    }
  | {
      status: 'version-missing';
      message: string;
      playlist?: Playlist;
      publisherName: string;
    }
  | {
      status: 'version-malformed';
      message: string;
      playlist?: Playlist;
      publisherName: string;
    }
  | {
      status: 'tracks-unavailable';
      message: string;
      playlist?: Playlist;
      version?: PlaylistVersion;
      failedTrackIds: string[];
      publisherName: string;
    };

/**
 * Read one track of a public playlist's version: from the station for a
 * station playlist, through the listener rules for a listener playlist.
 */
export async function loadPublicPlaylistTrack(
  playlist: Pick<PublicPlaylist, 'kind' | 'publisherName'>,
  versionTrack: PlaylistVersionTrack,
  stationPublisherName: string,
): Promise<Track | null> {
  if (playlist.kind === 'listener') {
    return loadListenerVersionTrack(versionTrack, playlist.publisherName, stationPublisherName);
  }
  const track = deserializeTrackFromQdn(
    await fetchQdnResourceData({
      service: TRACK_SERVICE,
      name: playlist.publisherName,
      identifier: getTrackQdnIdentifier(versionTrack.trackId),
    }),
  );
  return track?.trackId === versionTrack.trackId ? track : null;
}

function isPublicPlaylist(value: Playlist): boolean {
  return value.visibility === 'public' && !value.deletedAt;
}

async function loadPlaylistVersionForRef(
  publisherName: string,
  ref: { service: string; identifier: string },
  expectedVersionId: string,
  playlistId: string,
): Promise<PlaylistVersion> {
  const payload = await fetchQdnResourceData({
    service: ref.service,
    name: publisherName,
    identifier: ref.identifier,
  });
  const version = deserializePlaylistVersionFromQdn(payload);
  const computedTotalDurationMs = version
    ? version.tracks.reduce((sum, track) => sum + track.durationMs, 0)
    : 0;

  if (
    !version ||
    version.versionId !== expectedVersionId ||
    version.playlistId !== playlistId ||
    version.totalDurationMs <= 0 ||
    version.totalDurationMs !== computedTotalDurationMs ||
    version.tracks.length === 0
  ) {
    throw new Error(`Invalid playlist version: ${expectedVersionId}`);
  }

  return version;
}

async function buildPublicPlaylist(
  publisherName: string,
  qdnIdentifier: string,
  playlist: Playlist,
  kind: 'station' | 'listener',
): Promise<PublicPlaylist> {
  try {
    const versionRef =
      kind === 'listener'
        ? {
            service: VERSION_SERVICE,
            identifier: getListenerPlaylistVersionQdnIdentifier(playlist.latestVersionId),
          }
        : {
            service: VERSION_SERVICE,
            identifier: getPlaylistVersionQdnIdentifier(playlist.latestVersionId),
          };
    const version = await loadPlaylistVersionForRef(
      publisherName,
      versionRef,
      playlist.latestVersionId,
      playlist.playlistId,
    );
    return {
      ...playlist,
      publisherName,
      qdnIdentifier,
      kind,
      trackCount: version.tracks.length,
      totalDurationMs: version.totalDurationMs,
      versionStatus: 'ready',
      versionTracks: version.tracks,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Playlist version unavailable.';
    const versionStatus: PublicPlaylistVersionStatus = message.startsWith(
      'Invalid playlist version',
    )
      ? 'malformed'
      : 'missing';

    return {
      ...playlist,
      publisherName,
      qdnIdentifier,
      kind,
      trackCount: 0,
      totalDurationMs: 0,
      versionStatus,
      versionError: message,
    };
  }
}

export async function loadPublicPlaylists(
  publisherName?: string,
): Promise<PublicPlaylistLoadResult> {
  if (!publisherName) {
    return { status: 'complete', playlists: [], diagnostics: [] };
  }

  const [stationResults, { results: listenerResults, complete }] = await Promise.all([
    searchQdnResources({
      service: PLAYLIST_SERVICE,
      name: publisherName,
      query: PLAYLIST_IDENTIFIER_PREFIX,
      prefix: true,
      mode: 'ALL',
      limit: 500,
      includeMetadata: true,
    }),
    searchAllQdnResources({
      service: PLAYLIST_SERVICE,
      query: LISTENER_PLAYLIST_IDENTIFIER_PREFIX,
      prefix: true,
      mode: 'ALL',
      includeMetadata: true,
    }),
  ]);

  const uniqueRefs = new Map<string, { name: string; identifier: string }>();

  for (const result of stationResults) {
    if (
      !result.name ||
      result.name !== publisherName ||
      !result.identifier?.startsWith(PLAYLIST_IDENTIFIER_PREFIX)
    ) {
      continue;
    }

    uniqueRefs.set(`${result.name}\u0000${result.identifier}`, {
      name: result.name,
      identifier: result.identifier,
    });
  }

  for (const result of listenerResults) {
    if (!result.name || !result.identifier?.startsWith(LISTENER_PLAYLIST_IDENTIFIER_PREFIX)) {
      continue;
    }

    uniqueRefs.set(`${result.name}\u0000${result.identifier}`, {
      name: result.name,
      identifier: result.identifier,
    });
  }

  const playlists: PublicPlaylist[] = [];
  const diagnostics: PublicPlaylistDiagnostic[] = [];
  let incomplete = !complete;

  // Each read loads the playlist and, when it is public, its version.
  const readPlaylist = await readAhead(uniqueRefs.keys(), async (key) => {
    const ref = uniqueRefs.get(key)!;
    const playlist = deserializePlaylistFromQdn(
      await fetchQdnResourceData({
        service: PLAYLIST_SERVICE,
        name: ref.name,
        identifier: ref.identifier,
      }),
    );
    if (!playlist) return 'malformed';
    if (!isPublicPlaylist(playlist)) return 'private';
    return buildPublicPlaylist(
      ref.name,
      ref.identifier,
      playlist,
      ref.identifier.startsWith(LISTENER_PLAYLIST_IDENTIFIER_PREFIX) ? 'listener' : 'station',
    );
  });

  for (const [key, ref] of uniqueRefs) {
    try {
      const publicPlaylist = readPlaylist(key);

      if (publicPlaylist === 'malformed') {
        diagnostics.push({
          qdnIdentifier: ref.identifier,
          code: 'MALFORMED_RESOURCE',
          detail: 'Logical playlist resource is malformed.',
        });
        incomplete = true;
        continue;
      }

      if (publicPlaylist === 'private') continue;

      playlists.push(publicPlaylist);

      if (publicPlaylist.versionStatus !== 'ready') {
        diagnostics.push({
          qdnIdentifier: ref.identifier,
          code: 'VERSION_DEGRADED',
          detail: publicPlaylist.versionError ?? 'Playlist version could not be reconstructed.',
        });
        incomplete = true;
      }
    } catch (error) {
      if (isConfirmedQdnNotFoundError(error)) {
        diagnostics.push({
          qdnIdentifier: ref.identifier,
          code: 'RESOURCE_NOT_FOUND',
          detail: error instanceof Error ? error.message : 'Playlist resource was not found.',
        });
        continue;
      }

      // A publisher blocked by the node's operator is hidden on purpose.
      if (isBlockedQdnNameError(error)) continue;

      const code = getQdnResourceReadErrorCode(error);
      diagnostics.push({
        qdnIdentifier: ref.identifier,
        code: code === 'MALFORMED' ? 'MALFORMED_RESOURCE' : 'RESOURCE_UNAVAILABLE',
        detail: error instanceof Error ? error.message : 'Playlist resource could not be loaded.',
      });
      incomplete = true;
    }
  }

  return {
    status: incomplete ? 'incomplete' : 'complete',
    playlists: playlists.sort((left, right) => left.title.localeCompare(right.title)),
    diagnostics,
  };
}

async function loadPublicListenerPlaylistDetail(
  listenerName: string,
  playlistId: string,
  stationPublisherName?: string,
): Promise<PublicPlaylistDetailResult> {
  if (!stationPublisherName) {
    return {
      status: 'not-found',
      message: 'Station publisher information is required to resolve listener playlists.',
    };
  }

  const listenerDetail = await loadListenerPlaylistDetail(
    listenerName,
    stationPublisherName,
    playlistId,
  );

  if (listenerDetail.status === 'not-found') {
    return {
      status: 'not-found',
      message: listenerDetail.message,
    };
  }

  if (listenerDetail.status === 'version-missing') {
    return {
      status: 'version-missing',
      message: listenerDetail.message,
      publisherName: listenerName,
    };
  }

  if (listenerDetail.status === 'version-malformed') {
    return {
      status: 'version-malformed',
      message: listenerDetail.message,
      publisherName: listenerName,
    };
  }

  if (listenerDetail.status === 'tracks-unavailable') {
    return {
      status: 'tracks-unavailable',
      message: listenerDetail.message,
      version: listenerDetail.version,
      failedTrackIds: listenerDetail.failedTrackIds,
      publisherName: listenerName,
    };
  }

  if (listenerDetail.detail.playlist.deletedAt) {
    return {
      status: 'not-found',
      message: 'The publisher deleted this playlist.',
    };
  }

  if (listenerDetail.detail.playlist.visibility !== 'public') {
    return {
      status: 'private',
      message: 'This playlist is private.',
      playlist: listenerDetail.detail.playlist,
      publisherName: listenerName,
    };
  }

  return {
    status: 'ready',
    detail: {
      playlist: listenerDetail.detail.playlist,
      publisherName: listenerName,
      version: listenerDetail.detail.version,
      tracks: listenerDetail.detail.tracks,
      removedTrackIds: listenerDetail.detail.removedTrackIds,
    },
  };
}

export async function loadPublicPlaylistDetail(
  publisherName: string,
  playlistId: string,
  kind: 'station' | 'listener' = 'station',
  stationPublisherName?: string,
): Promise<PublicPlaylistDetailResult> {
  if (!publisherName || !playlistId) {
    return {
      status: 'not-found',
      message: 'A publisher and playlist identifier are required.',
    };
  }

  if (kind === 'listener') {
    return loadPublicListenerPlaylistDetail(publisherName, playlistId, stationPublisherName);
  }

  const qdnIdentifier = getPlaylistQdnIdentifier(playlistId);
  let playlist: Playlist | null = null;

  try {
    const payload = await fetchQdnResourceData({
      service: PLAYLIST_SERVICE,
      name: publisherName,
      identifier: qdnIdentifier,
    });
    playlist = deserializePlaylistFromQdn(payload);
  } catch {
    return {
      status: 'not-found',
      message: `Public playlist could not be loaded: ${qdnIdentifier}`,
    };
  }

  if (!playlist || playlist.playlistId !== playlistId) {
    return {
      status: 'invalid-playlist',
      message: `Playlist record is malformed or does not match: ${qdnIdentifier}`,
    };
  }

  if (!isPublicPlaylist(playlist)) {
    return {
      status: 'private',
      message: 'This playlist is private.',
      playlist,
      publisherName,
    };
  }

  if (!playlist.latestVersionId) {
    return {
      status: 'version-missing',
      message: 'This public playlist has no published version yet.',
      playlist,
      publisherName,
    };
  }

  let version: PlaylistVersion;
  try {
    version = await loadPlaylistVersionForRef(
      publisherName,
      {
        service: VERSION_SERVICE,
        identifier: getPlaylistVersionQdnIdentifier(playlist.latestVersionId),
      },
      playlist.latestVersionId,
      playlist.playlistId,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Playlist version unavailable.';
    return {
      status: message.startsWith('Invalid playlist version')
        ? 'version-malformed'
        : 'version-missing',
      message,
      playlist,
      publisherName,
    };
  }

  const loaded = await mapWithConcurrency(
    version.tracks,
    RECORD_READ_CONCURRENCY,
    async ({ trackId }) => {
      try {
        const payload = await fetchQdnResourceData({
          service: TRACK_SERVICE,
          name: publisherName,
          identifier: getTrackQdnIdentifier(trackId),
        });
        const track = deserializeTrackFromQdn(payload);
        return track?.trackId === trackId ? track : null;
      } catch (error) {
        return isConfirmedQdnNotFoundError(error) ? ('removed' as const) : null;
      }
    },
  );
  const tracks: PublicPlaylistTrack[] = loaded.flatMap((track) =>
    track && track !== 'removed' ? [{ track }] : [],
  );
  const removedTrackIds = version.tracks.flatMap(({ trackId }, index) =>
    loaded[index] === 'removed' ? [trackId] : [],
  );
  const failedTrackIds = version.tracks.flatMap(({ trackId }, index) =>
    loaded[index] === null ? [trackId] : [],
  );

  if (failedTrackIds.length > 0) {
    return {
      status: 'tracks-unavailable',
      message: `${failedTrackIds.length} track(s) could not be reconstructed.`,
      playlist,
      version,
      failedTrackIds,
      publisherName,
    };
  }

  return {
    status: 'ready',
    detail: {
      playlist,
      publisherName,
      version,
      tracks,
      removedTrackIds,
    },
  };
}
