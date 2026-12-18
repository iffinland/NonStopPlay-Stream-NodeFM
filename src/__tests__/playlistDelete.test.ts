/* ============================================================
 * NodeFM Station — Deleting whole playlists
 * ============================================================ */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../qortium/qdn', () => ({
  qdnJsonPublishFileName: (identifier: string) => `${identifier}.json`,
  removeStationResource: vi.fn(),
  fetchQdnResourceData: vi.fn(),
  publishMultipleResources: vi.fn(),
  publishResource: vi.fn(),
  searchQdnResources: vi.fn(),
}));

vi.mock('../qortium/stationAccess', () => ({ hasStationAccess: () => true }));

vi.mock('../features/playlists/services/playlistVersionReferenceService', async (original) => ({
  ...(await original<object>()),
  collectPlaylistReferences: vi.fn(),
  collectPlaylistVersionReferences: vi.fn(),
}));

import { publishMultipleResources, publishResource } from '../qortium/qdn';
import {
  collectPlaylistReferences,
  findPlaylistReferences,
} from '../features/playlists/services/playlistVersionReferenceService';
import {
  addPlaylist,
  deleteStationPlaylist,
  getPlaylistById,
  publishPlaylistVersion,
  resetPlaylistStore,
} from '../features/playlists/services/playlistStore';
import {
  deleteListenerPlaylist,
  resetListenerPlaylistStore,
} from '../features/listener-playlists/services/listenerPlaylistStore';
import type { Playlist, ScheduleEvent, Station } from '../types/domain';

const mockedBatch = vi.mocked(publishMultipleResources);
const mockedCollect = vi.mocked(collectPlaylistReferences);

function acceptAll() {
  mockedBatch.mockImplementation(async (resources) => ({
    accepted: true,
    action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
    published: resources.map((resource) => ({
      result: {},
      resource: {
        identifier: resource.identifier ?? null,
        name: resource.name,
        service: resource.service,
      },
      transactionSignature: 'signature',
    })),
    failures: [],
  }));
}

async function stationPlaylistWithTwoVersions() {
  const playlist = await addPlaylist({ title: 'Boom', ownerAddress: 'Q-owner' }, 'NodeFM');
  const first = await publishPlaylistVersion(
    {
      playlistId: playlist.playlistId,
      createdBy: 'Q-owner',
      tracks: [{ trackId: 't1', durationMs: 1000 }],
    },
    'NodeFM',
  );
  if (!first.ok) throw new Error('first version');
  const second = await publishPlaylistVersion(
    {
      playlistId: playlist.playlistId,
      createdBy: 'Q-owner',
      tracks: [{ trackId: 't2', durationMs: 2000 }],
      lastVersion: first.version,
    },
    'NodeFM',
  );
  if (!second.ok) throw new Error('second version');
  return { playlist, versionIds: [first.version.versionId, second.version.versionId] };
}

describe('deleting a station playlist', () => {
  beforeEach(() => {
    resetPlaylistStore();
    mockedBatch.mockReset();
    mockedCollect.mockReset();
    vi.mocked(publishResource).mockResolvedValue({
      accepted: true,
      action: 'PUBLISH_QDN_RESOURCE',
      resource: { identifier: null, name: 'NodeFM', service: 'PLAYLIST' },
    } as never);
    acceptAll();
    mockedCollect.mockResolvedValue([]);
  });

  it('removes the playlist and every version in one station update', async () => {
    const { playlist, versionIds } = await stationPlaylistWithTwoVersions();
    mockedBatch.mockClear();

    await deleteStationPlaylist(playlist.playlistId, 'NodeFM', 'Q-owner');

    expect(mockedCollect).toHaveBeenCalledWith(
      playlist.playlistId,
      expect.arrayContaining(versionIds),
      'NodeFM',
    );
    expect(mockedBatch).toHaveBeenCalledTimes(1);
    const removed = mockedBatch.mock.calls[0][0];
    expect(removed.every((resource) => resource.remove === true)).toBe(true);
    expect(removed.map((resource) => resource.identifier).sort()).toEqual(
      [
        `nodefm-playlist-${playlist.playlistId}`,
        ...versionIds.map((id) => `nodefm-playlist-version-${id}`),
      ].sort(),
    );
    expect(getPlaylistById(playlist.playlistId)).toBeUndefined();
  });

  it('refuses while the playlist is still used, and publishes nothing', async () => {
    const { playlist } = await stationPlaylistWithTwoVersions();
    mockedBatch.mockClear();
    mockedCollect.mockResolvedValue([
      { kind: 'station-default-rotation', id: 's', label: 'NodeFM default rotation' },
    ]);

    await expect(deleteStationPlaylist(playlist.playlistId, 'NodeFM', 'Q-owner')).rejects.toThrow(
      /still used by NodeFM default rotation/,
    );
    expect(mockedBatch).not.toHaveBeenCalled();
    expect(getPlaylistById(playlist.playlistId)).toBeDefined();
  });
});

describe('what keeps a playlist from being deleted', () => {
  const NOW = Date.parse('2026-12-16T12:00:00Z');
  const event = (eventId: string, endUtc: string): ScheduleEvent =>
    ({
      eventId,
      title: eventId,
      startUtc: '2026-12-01T10:00:00Z',
      endUtc,
      source: { type: 'playlist', playlistId: 'p1', playlistVersionId: 'v1' },
    }) as unknown as ScheduleEvent;

  it('counts schedules, rotation and jingles, not its own latest version or old programs', () => {
    const own = { playlistId: 'p1', latestVersionId: 'v2', title: 'Boom' } as Playlist;
    const station = {
      stationId: 's',
      name: 'NodeFM',
      defaultRotationPlaylistVersionId: 'other',
      jingles: { playlistId: 'p1', everyTracks: 4, tracks: [] },
    } as unknown as Station;

    const references = findPlaylistReferences({
      playlistId: 'p1',
      versionIds: ['v1', 'v2'],
      playlists: [own],
      scheduleEvents: [
        event('Long ago', '2026-12-01T11:00:00Z'),
        event('Tonight', '2026-12-16T20:00:00Z'),
      ],
      scheduleRecurrences: [],
      station,
      nowMs: NOW,
    });

    expect(references.map((reference) => reference.label)).toEqual(['Tonight', 'NodeFM jingles']);
  });
});

describe('deleting your own listener playlist', () => {
  beforeEach(() => {
    resetListenerPlaylistStore();
    mockedBatch.mockReset();
    acceptAll();
  });

  it('publishes it again as private with a deletion mark', async () => {
    const playlist: Playlist = {
      schemaVersion: 1,
      playlistId: 'lp1',
      ownerAddress: 'Q-listener',
      title: 'Mine',
      visibility: 'public',
      latestVersionId: 'v1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    await deleteListenerPlaylist(playlist, 'Listener');

    const [resource] = mockedBatch.mock.calls[0][0];
    expect(resource).toMatchObject({
      service: 'PLAYLIST',
      name: 'Listener',
      identifier: 'nodefm-listener-playlist-lp1',
    });
    const record = JSON.parse(atob(String(resource.bytesBase64))) as Playlist;
    expect(record.visibility).toBe('private');
    expect(record.deletedAt).toBeTruthy();
  });

  it('reports a publish Hub did not confirm', async () => {
    mockedBatch.mockResolvedValue({
      accepted: false,
      action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
      published: [],
      failures: [],
    });
    await expect(
      deleteListenerPlaylist({ playlistId: 'lp1', ownerAddress: 'Q' } as Playlist, 'Listener'),
    ).rejects.toThrow(/Failed to delete the playlist/);
  });
});
