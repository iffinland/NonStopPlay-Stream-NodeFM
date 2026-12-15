import { describe, expect, it } from 'vitest';
import type { Station } from '../types/domain';
import {
  addBlockedSender,
  isSenderBlocked,
  removeBlockedSender,
  withoutBlockedPending,
} from '../features/station/blockedSenders';
import {
  MAX_BLOCKED_SENDERS,
  deserializeStationFromQdn,
  editStation,
} from '../features/station/services/stationService';

const station: Station = {
  schemaVersion: 1,
  stationId: 'station-1',
  name: 'NodeFM',
  publisherName: 'NodeFM',
  ownerAddress: 'Q-owner',
  timezone: 'UTC',
  defaultRotationPlaylistId: 'p1',
  defaultRotationPlaylistVersionId: 'v1',
  stationEpochUtc: '2026-01-01T00:00:00.000Z',
  messagingEnabled: false,
  tipsEnabled: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const AT = '2026-12-15T12:00:00.000Z';

describe('blocked senders', () => {
  it('blocks by wallet address, once, and unblocks', () => {
    let list = addBlockedSender([], { address: ' Q-spam ', name: 'spammer' }, AT);
    expect(list).toEqual([{ address: 'Q-spam', name: 'spammer', blockedAt: AT }]);
    list = addBlockedSender(list, { address: 'Q-spam', name: 'new-name' }, AT);
    expect(list).toHaveLength(1);
    const blocked = { ...station, blockedSenders: list };
    expect(isSenderBlocked(blocked, 'Q-spam')).toBe(true);
    expect(isSenderBlocked(blocked, 'Q-other')).toBe(false);
    expect(isSenderBlocked(null, 'Q-spam')).toBe(false);
    expect(removeBlockedSender(list, 'Q-spam')).toEqual([]);
  });

  it('hides only pending reviews from blocked senders', () => {
    const reviews = [
      { id: 1, status: 'PENDING', address: 'Q-spam' },
      { id: 2, status: 'ACCEPTED', address: 'Q-spam' },
      { id: 3, status: 'PENDING', address: 'Q-good' },
    ];
    const result = withoutBlockedPending(
      reviews,
      (address) => address === 'Q-spam',
      (review) => review.address,
    );
    expect(result.visible.map((review) => review.id)).toEqual([2, 3]);
    expect(result.hidden).toBe(1);
  });

  it('keeps the block list when other settings are saved', () => {
    const blocked = editStation(station, {
      blockedSenders: [{ address: 'Q-spam', blockedAt: AT }],
    });
    const renamed = editStation(blocked, { name: 'NodeFM Radio' });
    expect(renamed.blockedSenders).toEqual([{ address: 'Q-spam', blockedAt: AT }]);
  });

  it('refuses a list that is too long', () => {
    const tooMany = Array.from({ length: MAX_BLOCKED_SENDERS + 1 }, (_, i) => ({
      address: `Q-${i}`,
      blockedAt: AT,
    }));
    expect(() => editStation(station, { blockedSenders: tooMany })).toThrow(/blocked senders/);
  });

  it('keeps the station on the air when the stored list is unusable', () => {
    const parsed = deserializeStationFromQdn({ ...station, blockedSenders: 'everyone' });
    expect(parsed).not.toBeNull();
    expect(parsed?.blockedSenders).toBeUndefined();
    const valid = { ...station, blockedSenders: [{ address: 'Q-spam', blockedAt: AT }] };
    expect(deserializeStationFromQdn(valid)).toBe(valid);
  });
});
