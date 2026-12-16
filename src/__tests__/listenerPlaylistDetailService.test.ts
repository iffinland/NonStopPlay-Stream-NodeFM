/* ============================================================
 * NodeFM Station — Listener Playlist Detail / Missing Track Tests
 * ============================================================ */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../qortium/qdn', () => ({
  qdnJsonPublishFileName: (identifier: string) => `${identifier}.json`,
  fetchQdnResourceData: vi.fn(),
}));

vi.mock('../features/radio/player/resolveTrackPlayback', () => ({
  resolveQdnCoverUrl: vi.fn(),
}));

import { fetchQdnResourceData } from '../qortium/qdn';
import { QdnResourceReadError } from '../qortium/qdnReadError';
import { loadListenerPlaylistDetail } from '../features/listener-playlists/services/listenerPlaylistDetailService';
import {
  createListenerTrackSubmission,
  getSubmissionAudioQdnIdentifier,
  getSubmissionQdnIdentifier,
} from '../features/listener-submissions/services/submissionService';

const mockedFetch = vi.mocked(fetchQdnResourceData);

describe('listener playlist detail', () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it('reports missing canonical tracks without deleting immutable version entries', async () => {
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === 'nodefm-listener-playlist-p1') {
        return {
          playlistId: 'p1',
          ownerAddress: 'Q-listener-a',
          title: 'Forest Night',
          visibility: 'private',
          latestVersionId: 'v1',
        };
      }

      if (ref.identifier === 'nodefm-lp-ver-v1') {
        return {
          playlistId: 'p1',
          versionId: 'v1',
          versionNumber: 1,
          createdBy: 'Q-listener-a',
          createdAt: '2026-08-29T00:00:00.000Z',
          tracks: [
            { trackId: 't1', durationMs: 1000 },
            { trackId: 't2', durationMs: 2000 },
          ],
          totalDurationMs: 3000,
        };
      }

      if (ref.identifier === 'nodefm-track-t1') {
        return {
          trackId: 't1',
          ownerAddress: 'Q-owner',
          title: 'One',
          audio: { service: 'AUDIO', name: 'NodeFM' },
          durationMs: 1000,
          source: 'qdn-existing',
        };
      }

      throw new Error(`missing ${String(ref.identifier)}`);
    });

    const result = await loadListenerPlaylistDetail('listener-a', 'NodeFM', 'p1');
    expect(result.status).toBe('tracks-unavailable');
    if (result.status === 'tracks-unavailable') {
      expect(result.version.tracks).toHaveLength(2);
      expect(result.failedTrackIds).toEqual(['t2']);
    }
  });

  it('resolves owner-listener tracks from the immutable submission resource', async () => {
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === 'nodefm-listener-playlist-p1') {
        return {
          playlistId: 'p1',
          ownerAddress: 'Q-listener-a',
          title: 'Own Mix',
          visibility: 'private',
          latestVersionId: 'v1',
        };
      }

      if (ref.identifier === 'nodefm-lp-ver-v1') {
        return {
          playlistId: 'p1',
          versionId: 'v1',
          versionNumber: 1,
          createdBy: 'Q-listener-a',
          createdAt: '2026-08-29T00:00:00.000Z',
          tracks: [
            {
              trackId: 'sub-1',
              durationMs: 120_000,
              kind: 'OWNER_TRACK',
              ownerName: 'listener-a',
            },
          ],
          totalDurationMs: 120_000,
        };
      }

      if (ref.identifier === getSubmissionQdnIdentifier('sub-1')) {
        return createListenerTrackSubmission({
          submissionId: 'sub-1',
          submitterName: 'listener-a',
          submitterAddress: 'Q-listener-a',
          title: 'My Song',
          audio: {
            service: 'AUDIO',
            name: 'listener-a',
            identifier: getSubmissionAudioQdnIdentifier('sub-1'),
          },
          durationMs: 120_000,
        });
      }

      throw new Error(`missing ${String(ref.identifier)}`);
    });

    const result = await loadListenerPlaylistDetail('listener-a', 'NodeFM', 'p1');
    expect(result.status).toBe('ready');
    if (result.status === 'ready') {
      expect(result.detail.tracks[0].track.trackId).toBe('sub-1');
      expect(result.detail.tracks[0].track.source).toBe('listener-owned');
    }
  });

  it('opens a playlist whose station tracks were removed, without them', async () => {
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === 'nodefm-listener-playlist-p1') {
        return {
          playlistId: 'p1',
          ownerAddress: 'Q-listener-a',
          title: 'Forest Night',
          visibility: 'public',
          latestVersionId: 'v1',
        };
      }
      if (ref.identifier === 'nodefm-lp-ver-v1') {
        return {
          playlistId: 'p1',
          versionId: 'v1',
          versionNumber: 1,
          createdBy: 'Q-listener-a',
          createdAt: '2026-08-29T00:00:00.000Z',
          tracks: [
            { trackId: 't1', durationMs: 1000 },
            { trackId: 't2', durationMs: 2000 },
          ],
          totalDurationMs: 3000,
        };
      }
      if (ref.identifier === 'nodefm-track-t1') {
        return {
          trackId: 't1',
          ownerAddress: 'Q-owner',
          title: 'One',
          audio: { service: 'AUDIO', name: 'NodeFM' },
          durationMs: 1000,
          source: 'qdn-existing',
        };
      }
      throw new QdnResourceReadError('NOT_FOUND', 'This resource was removed from the station.');
    });

    const result = await loadListenerPlaylistDetail('listener-a', 'NodeFM', 'p1');
    expect(result.status).toBe('ready');
    if (result.status === 'ready') {
      expect(result.detail.tracks.map(({ track }) => track.trackId)).toEqual(['t1']);
      expect(result.detail.removedTrackIds).toEqual(['t2']);
    }
  });
});
