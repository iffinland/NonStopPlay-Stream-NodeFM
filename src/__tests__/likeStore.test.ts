/* ============================================================
 * NodeFM Station — Like Store QDN Tests
 *
 * Exercises mode=ALL discovery, identifier deduplication,
 * name-wallet validation, and remote-failure safety.
 * ============================================================ */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../qortium/qdn', () => ({
  qdnJsonPublishFileName: (identifier: string) => `${identifier}.json`,
  fetchQdnResourceData: vi.fn(),
  publishResource: vi.fn(),
  searchQdnResources: vi.fn(),
}));

vi.mock('../qortium/identity', () => ({
  resolveNameWalletAddress: vi.fn(),
}));

import { fetchQdnResourceData, publishResource, searchQdnResources } from '../qortium/qdn';
import { resolveNameWalletAddress } from '../qortium/identity';
import { QdnResourceReadError } from '../qortium/qdnReadError';
import {
  buildLegacyTrackLikeIdentifier,
  buildTrackLikeEnvelope,
  buildTrackLikeIdentifier,
} from '../features/likes/services/likeService';
import {
  getLikeDiagnostics,
  getLikeIncomplete,
  getLikeRecords,
  getTrackIdsLikedByUser,
  getTrackLikeAggregate,
  loadLikeRecords,
  resetLikeStore,
  setLikeBlockedAddresses,
  setTrackLike,
} from '../features/likes/services/likeStore';

const mockedFetch = vi.mocked(fetchQdnResourceData);
const mockedPublish = vi.mocked(publishResource);
const mockedSearch = vi.mocked(searchQdnResources);
const mockedResolveName = vi.mocked(resolveNameWalletAddress);

function envelope(trackId: string, publisherName: string, walletAddress: string) {
  const identifier = buildTrackLikeIdentifier(trackId, walletAddress);
  return {
    identifier,
    payload: buildTrackLikeEnvelope(
      {
        operation: 'like',
        targetType: 'track',
        targetId: trackId,
        state: 'active',
        publisherName,
        walletAddress,
      },
      identifier,
      '2026-01-01T00:00:00.000Z',
    ),
  };
}

describe('Like store discovery', () => {
  beforeEach(() => {
    resetLikeStore();
    mockedFetch.mockReset();
    mockedPublish.mockReset();
    mockedSearch.mockReset();
    mockedResolveName.mockReset();
  });

  it('uses mode=ALL and reconstructs distinct Like records without double-fetching duplicates', async () => {
    const alice = envelope('track-1', 'alice', 'Q-alice');
    const bob = envelope('track-1', 'bob', 'Q-bob');

    mockedSearch.mockResolvedValue([
      { service: 'JSON', name: 'alice', identifier: alice.identifier, created: 1, updated: 2 },
      { service: 'JSON', name: 'alice', identifier: alice.identifier, created: 1, updated: 2 },
      { service: 'JSON', name: 'bob', identifier: bob.identifier, created: 1, updated: 2 },
    ]);
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === alice.identifier) return alice.payload;
      if (ref.identifier === bob.identifier) return bob.payload;
      throw new Error(`Unexpected fetch: ${ref.identifier}`);
    });
    mockedResolveName.mockImplementation(async (name) => (name === 'alice' ? 'Q-alice' : 'Q-bob'));

    await loadLikeRecords();

    expect(mockedSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'ALL',
        prefix: true,
      }),
    );
    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(getLikeRecords()).toHaveLength(2);
    expect(getTrackLikeAggregate('track-1').count).toBe(2);
  });

  it('lists the tracks one account likes, the newest Like first', async () => {
    const older = envelope('track-1', 'alice', 'Q-alice');
    const newer = envelope('track-2', 'alice', 'Q-alice');
    const other = envelope('track-3', 'bob', 'Q-bob');
    mockedSearch.mockResolvedValue([
      { service: 'JSON', name: 'alice', identifier: older.identifier, created: 1, updated: 5 },
      { service: 'JSON', name: 'alice', identifier: newer.identifier, created: 1, updated: 9 },
      { service: 'JSON', name: 'bob', identifier: other.identifier, created: 1, updated: 7 },
    ]);
    mockedFetch.mockImplementation(async (ref) => {
      for (const item of [older, newer, other]) {
        if (ref.identifier === item.identifier) return item.payload;
      }
      throw new Error(`Unexpected fetch: ${ref.identifier}`);
    });
    mockedResolveName.mockImplementation(async (name) => (name === 'alice' ? 'Q-alice' : 'Q-bob'));

    await loadLikeRecords();

    expect(getTrackIdsLikedByUser('Q-alice')).toEqual(['track-2', 'track-1']);
    expect(getTrackIdsLikedByUser(null)).toEqual([]);
  });

  it('does not count Likes from an account the station blocked', async () => {
    const alice = envelope('track-1', 'alice', 'Q-alice');
    const bob = envelope('track-1', 'bob', 'Q-bob');
    mockedSearch.mockResolvedValue([
      { service: 'JSON', name: 'alice', identifier: alice.identifier, created: 1, updated: 2 },
      { service: 'JSON', name: 'bob', identifier: bob.identifier, created: 1, updated: 2 },
    ]);
    mockedFetch.mockImplementation(async (ref) =>
      ref.identifier === alice.identifier ? alice.payload : bob.payload,
    );
    mockedResolveName.mockImplementation(async (name) => (name === 'alice' ? 'Q-alice' : 'Q-bob'));
    await loadLikeRecords();

    setLikeBlockedAddresses(['Q-bob']);
    expect(getTrackLikeAggregate('track-1')).toMatchObject({
      count: 1,
      likerAddresses: ['Q-alice'],
    });

    setLikeBlockedAddresses([]);
    expect(getTrackLikeAggregate('track-1').count).toBe(2);
  });

  it('marks the load incomplete when a Like read fails transiently, but skips a confirmed NOT_FOUND', async () => {
    const alice = envelope('track-1', 'alice', 'Q-alice');
    const bob = envelope('track-1', 'bob', 'Q-bob');
    const carol = envelope('track-1', 'carol', 'Q-carol');

    mockedSearch.mockResolvedValue([
      { service: 'JSON', name: 'alice', identifier: alice.identifier, created: 1, updated: 2 },
      { service: 'JSON', name: 'bob', identifier: bob.identifier, created: 1, updated: 2 },
      { service: 'JSON', name: 'carol', identifier: carol.identifier, created: 1, updated: 2 },
    ]);
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === alice.identifier) return alice.payload;
      if (ref.identifier === bob.identifier) {
        throw new QdnResourceReadError('NOT_FOUND', 'QDN resource does not exist');
      }
      throw new Error('Data unavailable. Please try again later.');
    });
    mockedResolveName.mockResolvedValue('Q-alice');

    await loadLikeRecords();

    expect(getLikeRecords()).toHaveLength(1);
    expect(getLikeIncomplete()).toBe(true);
  });

  it('does not mark the load incomplete for a confirmed NOT_FOUND alone', async () => {
    const bob = envelope('track-1', 'bob', 'Q-bob');
    mockedSearch.mockResolvedValue([
      { service: 'JSON', name: 'bob', identifier: bob.identifier, created: 1, updated: 2 },
    ]);
    mockedFetch.mockRejectedValue(new QdnResourceReadError('NOT_FOUND', 'does not exist'));

    await loadLikeRecords();

    expect(getLikeRecords()).toHaveLength(0);
    expect(getLikeIncomplete()).toBe(false);
  });

  it('skips Likes of a blocked publisher without marking the load incomplete', async () => {
    const alice = envelope('track-1', 'alice', 'Q-alice');
    mockedSearch.mockResolvedValue([
      { service: 'JSON', name: 'alice', identifier: alice.identifier, created: 1, updated: 2 },
    ]);
    mockedFetch.mockRejectedValue(
      new Error(
        'QDN error 1401: Unable to request missing data for file X because the name is blocked',
      ),
    );

    await loadLikeRecords();
    expect(getLikeIncomplete()).toBe(false);
    expect(getLikeRecords()).toHaveLength(0);
  });

  it('keeps discovery order for records and diagnostics when fetches finish out of order (B-04)', async () => {
    const likes = ['a', 'b', 'c', 'd'].map((suffix) =>
      envelope('track-1', `user-${suffix}`, `Q-${suffix}`),
    );
    mockedSearch.mockResolvedValue([
      { service: 'JSON', name: 'user-a', identifier: likes[0].identifier, created: 1, updated: 2 },
      { service: 'JSON', name: ' ', identifier: 'nodefm-like-no-metadata' },
      { service: 'JSON', name: 'user-b', identifier: likes[1].identifier, created: 1, updated: 2 },
      { service: 'JSON', name: 'user-c', identifier: likes[2].identifier, created: 1, updated: 2 },
      { service: 'JSON', name: 'user-d', identifier: likes[3].identifier, created: 1, updated: 2 },
    ]);
    let inFlight = 0;
    let maxInFlight = 0;
    const delays = [40, 30, 20, 10];
    mockedFetch.mockImplementation(async (ref) => {
      const index = likes.findIndex((like) => like.identifier === ref.identifier);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, delays[index]));
      inFlight -= 1;
      if (index === 1) throw new Error('Data unavailable. Please try again later.');
      return likes[index].payload;
    });
    mockedResolveName.mockImplementation(async (name) => `Q-${name.slice('user-'.length)}`);

    await loadLikeRecords();

    expect(maxInFlight).toBeGreaterThan(1);
    expect(getLikeRecords().map((record) => record.metadata.identifier)).toEqual([
      likes[0].identifier,
      likes[2].identifier,
      likes[3].identifier,
    ]);
    expect(getLikeDiagnostics().map((diagnostic) => diagnostic.code)).toEqual([
      'INVALID_METADATA',
      'MALFORMED_ENVELOPE',
    ]);
    expect(getLikeIncomplete()).toBe(true);
  });

  it('reads legacy Like identifiers published before the bounded format', async () => {
    const trackId = 'track-1';
    const publisherName = 'alice';
    const walletAddress = 'Q-alice';
    const legacyIdentifier = buildLegacyTrackLikeIdentifier(trackId, walletAddress);

    mockedSearch.mockResolvedValue([
      {
        service: 'JSON',
        name: publisherName,
        identifier: legacyIdentifier,
        created: 1,
        updated: 2,
      },
    ]);
    mockedFetch.mockResolvedValue(
      buildTrackLikeEnvelope(
        {
          operation: 'like',
          targetType: 'track',
          targetId: trackId,
          state: 'active',
          publisherName,
          walletAddress,
        },
        legacyIdentifier,
        '2026-01-01T00:00:00.000Z',
      ),
    );
    mockedResolveName.mockResolvedValue(walletAddress);

    await loadLikeRecords();

    expect(getLikeRecords()).toHaveLength(1);
    expect(getTrackLikeAggregate(trackId).count).toBe(1);
  });

  it('does not turn a failed Like publish into local success', async () => {
    mockedPublish.mockRejectedValue(new Error('Publish failed'));

    await expect(setTrackLike('track-1', 'active', 'alice', 'Q-alice')).rejects.toThrow(
      /publish failed/i,
    );
    expect(getLikeRecords()).toEqual([]);
  });
});
