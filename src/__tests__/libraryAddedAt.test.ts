import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../qortium/qdn', () => ({
  qdnJsonPublishFileName: (identifier: string) => `${identifier}.json`,
  searchQdnResources: vi.fn(),
  fetchQdnResourceData: vi.fn(),
  publishResource: vi.fn(),
  removeStationResource: vi.fn(),
}));

import { fetchQdnResourceData, searchQdnResources } from '../qortium/qdn';
import {
  getLibraryTracks,
  getTrackAddedAtMs,
  loadLibrary,
  resetLibrary,
} from '../features/library/services/libraryService';
import {
  EMPTY_TRACK_FILTERS,
  filterAndSortTracks,
} from '../features/tracks/selectors/trackFiltering';

const BATCH_TIME = '2026-01-01T00:00:00.000Z';

function track(trackId: string, title: string) {
  return {
    trackId,
    ownerAddress: 'Q-owner',
    title,
    audio: { service: 'AUDIO', name: 'Owner', identifier: `audio-${trackId}` },
    durationMs: 1000,
    source: 'station-upload',
    // A bulk import gives every track of a batch this same time.
    createdAt: BATCH_TIME,
    updatedAt: BATCH_TIME,
  };
}

describe('when a track reached the station', () => {
  beforeEach(() => {
    resetLibrary();
    vi.mocked(searchQdnResources).mockReset();
    vi.mocked(fetchQdnResourceData).mockReset();
  });

  it('uses the QDN record time, so "newest" is not alphabetical inside one bulk import', async () => {
    vi.mocked(searchQdnResources).mockResolvedValue([
      { service: 'JSON', name: 'Owner', identifier: 'nodefm-track-a', created: 1_000 },
      { service: 'JSON', name: 'Owner', identifier: 'nodefm-track-b', created: 3_000 },
      { service: 'JSON', name: 'Owner', identifier: 'nodefm-track-c', created: 2_000 },
    ]);
    const records: Record<string, ReturnType<typeof track>> = {
      'nodefm-track-a': track('a', 'Alpha'),
      'nodefm-track-b': track('b', 'Bravo'),
      'nodefm-track-c': track('c', 'Charlie'),
    };
    vi.mocked(fetchQdnResourceData).mockImplementation(
      async (ref) => records[String(ref.identifier)],
    );

    await loadLibrary('Owner', 'Q-owner');
    const tracks = getLibraryTracks();

    expect(getTrackAddedAtMs(tracks.find((t) => t.trackId === 'b')!)).toBe(3_000);
    expect(
      filterAndSortTracks(tracks, EMPTY_TRACK_FILTERS, 'newest', undefined, getTrackAddedAtMs).map(
        (t) => t.title,
      ),
    ).toEqual(['Bravo', 'Charlie', 'Alpha']);
  });

  it("falls back to the track's own time without a QDN record time", async () => {
    vi.mocked(searchQdnResources).mockResolvedValue([
      { service: 'JSON', name: 'Owner', identifier: 'nodefm-track-a' },
    ]);
    vi.mocked(fetchQdnResourceData).mockResolvedValue(track('a', 'Alpha'));

    await loadLibrary('Owner', 'Q-owner');

    expect(getTrackAddedAtMs(getLibraryTracks()[0])).toBe(Date.parse(BATCH_TIME));
  });
});
