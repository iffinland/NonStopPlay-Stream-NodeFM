/* ============================================================
 * NodeFM Station — Playlist covers
 *
 * Own cover → a track cover from the playlist → default cover, and
 * saving an own cover in one Hub approval.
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

import { publishMultipleResources, publishResource } from '../qortium/qdn';
import {
  clearPlaylistCoverLookupCache,
  findPlaylistTrackCover,
  getOwnPlaylistCover,
  pickTrackCover,
} from '../features/playlists/services/playlistCoverService';
import {
  addPlaylist,
  getPlaylistById,
  resetPlaylistStore,
  setStationPlaylistCover,
  updatePlaylist,
} from '../features/playlists/services/playlistStore';
import type { QdnResourceRef } from '../types/domain';

const mockedBatch = vi.mocked(publishMultipleResources);

const coverA: QdnResourceRef = { service: 'IMAGE', name: 'NodeFM', identifier: 'cover-a' };
const coverB: QdnResourceRef = { service: 'IMAGE', name: 'NodeFM', identifier: 'cover-b' };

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

function imageUpload() {
  return {
    file: new File([new Uint8Array([1, 2, 3])], 'cover.png', { type: 'image/png' }),
    bytesBase64: 'AQID',
  };
}

describe('which cover a playlist shows', () => {
  it('uses only a usable own cover', () => {
    expect(getOwnPlaylistCover({ cover: coverA })).toEqual(coverA);
    expect(getOwnPlaylistCover({})).toBeUndefined();
    expect(
      getOwnPlaylistCover({ cover: { service: '', name: 'x' } as QdnResourceRef }),
    ).toBeUndefined();
  });

  it('takes the first track in playlist order that has a cover', () => {
    const tracks = new Map([
      ['t1', {}],
      ['t2', { cover: coverB }],
      ['t3', { cover: coverA }],
    ]);
    expect(pickTrackCover([{ trackId: 't1' }, { trackId: 't2' }, { trackId: 't3' }], tracks)).toBe(
      coverB,
    );
    expect(pickTrackCover([{ trackId: 't1' }, { trackId: 'missing' }], tracks)).toBeUndefined();
  });
});

describe('finding a track cover for a card', () => {
  beforeEach(() => clearPlaylistCoverLookupCache());

  const versionTracks = [
    { trackId: 'gone', durationMs: 1 },
    { trackId: 'plain', durationMs: 1 },
    { trackId: 'covered', durationMs: 1 },
    { trackId: 'later', durationMs: 1 },
  ];

  it('skips unreadable tracks, stops at the first cover and remembers it', async () => {
    const loadTrack = vi.fn(async ({ trackId }: { trackId: string }) => {
      if (trackId === 'gone') throw new Error('NOT_FOUND');
      return trackId === 'covered' ? { cover: coverA } : {};
    });

    await expect(findPlaylistTrackCover('v1', versionTracks, loadTrack)).resolves.toEqual(coverA);
    expect(loadTrack.mock.calls.map(([track]) => track.trackId)).toEqual([
      'gone',
      'plain',
      'covered',
    ]);

    await findPlaylistTrackCover('v1', versionTracks, loadTrack);
    expect(loadTrack).toHaveBeenCalledTimes(3);
  });

  it('reads only a few tracks and then gives the default cover', async () => {
    const loadTrack = vi.fn(async () => ({}));
    await expect(findPlaylistTrackCover('v2', versionTracks, loadTrack, 2)).resolves.toBe(
      undefined,
    );
    expect(loadTrack).toHaveBeenCalledTimes(2);
  });
});

describe('saving a station playlist cover', () => {
  beforeEach(() => {
    resetPlaylistStore();
    mockedBatch.mockReset();
    vi.mocked(publishResource).mockResolvedValue({
      accepted: true,
      action: 'PUBLISH_QDN_RESOURCE',
      resource: { identifier: null, name: 'NodeFM', service: 'PLAYLIST' },
    } as never);
    acceptAll();
  });

  it('publishes the image and the playlist record together', async () => {
    const playlist = await addPlaylist({ title: 'Boom', ownerAddress: 'Q-owner' }, 'NodeFM');

    const updated = await setStationPlaylistCover(playlist.playlistId, imageUpload(), 'NodeFM');

    expect(mockedBatch).toHaveBeenCalledTimes(1);
    const [image, record] = mockedBatch.mock.calls[0][0];
    expect(image.service).toBe('IMAGE');
    expect(record.identifier).toBe(`nodefm-playlist-${playlist.playlistId}`);
    expect(updated.cover).toEqual({
      service: 'IMAGE',
      name: 'NodeFM',
      identifier: image.identifier,
    });
    expect(JSON.parse(atob(record.bytesBase64!)).cover).toEqual(updated.cover);
    expect(getPlaylistById(playlist.playlistId)?.cover).toEqual(updated.cover);
  });

  it('keeps the cover when other details change, and removes it on request', async () => {
    const playlist = await addPlaylist({ title: 'Boom', ownerAddress: 'Q-owner' }, 'NodeFM');
    const withCover = await setStationPlaylistCover(playlist.playlistId, imageUpload(), 'NodeFM');

    const renamed = await updatePlaylist(playlist.playlistId, { title: 'Boom 2' }, 'NodeFM');
    expect(renamed.cover).toEqual(withCover.cover);

    mockedBatch.mockClear();
    const removed = await setStationPlaylistCover(playlist.playlistId, null, 'NodeFM');
    expect(mockedBatch.mock.calls[0][0]).toHaveLength(1);
    expect(removed.cover).toBeUndefined();
    expect(getPlaylistById(playlist.playlistId)?.cover).toBeUndefined();
  });

  it('changes nothing when Hub does not confirm both resources', async () => {
    const playlist = await addPlaylist({ title: 'Boom', ownerAddress: 'Q-owner' }, 'NodeFM');
    mockedBatch.mockResolvedValue({
      accepted: false,
      action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
      published: [],
      failures: [
        {
          resource: { identifier: 'x', name: 'NodeFM', service: 'IMAGE' },
          error: 'User declined',
        },
      ],
    } as never);

    await expect(
      setStationPlaylistCover(playlist.playlistId, imageUpload(), 'NodeFM'),
    ).rejects.toThrow(/User declined/);
    expect(getPlaylistById(playlist.playlistId)?.cover).toBeUndefined();
  });
});
