/* ============================================================
 * NodeFM Station — Playlist Audio Tests (N-06)
 * ============================================================ */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../qortium/qdn', () => ({
  ensureQdnResourceReady: vi.fn(),
  getQdnResourceStreamUrl: vi.fn(),
}));

import { ensureQdnResourceReady, getQdnResourceStreamUrl } from '../qortium/qdn';
import { resolvePlaylistAudio } from '../features/playlists/services/playlistAudio';
import type { Track } from '../types/domain';

const ready = vi.mocked(ensureQdnResourceReady);
const url = vi.mocked(getQdnResourceStreamUrl);

const entries = (...ids: string[]) =>
  ids.map((id) => ({
    track: {
      trackId: id,
      title: `Track ${id}`,
      audio: { service: 'AUDIO', name: 'NodeFM', identifier: id },
      durationMs: 1000,
    } as Track,
  }));

describe('resolvePlaylistAudio', () => {
  beforeEach(() => {
    ready.mockReset().mockResolvedValue(undefined);
    url.mockReset().mockImplementation(async (ref) => `/arbitrary/${ref.identifier}`);
  });

  it('waits only for the first track and keeps the exact order', async () => {
    const result = await resolvePlaylistAudio(entries('a', 'b', 'c'));

    expect(result.tracks.map((item) => item.trackId)).toEqual(['a', 'b', 'c']);
    expect(result.startIndex).toBe(0);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(result.tracks[1].resource?.identifier).toBe('b');
  });

  it('starts at the requested track even when an earlier one is not published', async () => {
    url.mockImplementation(async (ref) => {
      if (ref.identifier === 'a') throw new Error('Resource does not exist');
      return `/arbitrary/${ref.identifier}`;
    });
    const result = await resolvePlaylistAudio(entries('a', 'b', 'c'), { startIndex: 2 });

    expect(result.tracks[result.startIndex].trackId).toBe('c');
    expect(result.missing).toEqual([{ index: 0, trackId: 'a', title: 'Track a' }]);
  });

  it('starts with the next track when the first cannot be downloaded', async () => {
    ready.mockRejectedValueOnce(new Error('not ready'));
    const result = await resolvePlaylistAudio(entries('a', 'b'));

    expect(result.tracks.map((item) => item.trackId)).toEqual(['b']);
    expect(result.startIndex).toBe(0);
  });

  it('gives up after a few attempts', async () => {
    ready.mockRejectedValue(new Error('not ready'));
    const result = await resolvePlaylistAudio(entries('a', 'b', 'c', 'd', 'e', 'f', 'g'));

    expect(result.tracks).toEqual([]);
    expect(ready).toHaveBeenCalledTimes(5);
  });

  it('returns nothing when cancelled', async () => {
    const result = await resolvePlaylistAudio(entries('a'), { isCancelled: () => true });
    expect(result.tracks).toEqual([]);
    expect(ready).not.toHaveBeenCalled();
  });
});
