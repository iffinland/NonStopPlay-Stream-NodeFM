// @vitest-environment jsdom

/* ============================================================
 * NodeFM Station — Station Snapshot (P-03)
 *
 * A returning listener continues from the last visit; fresh data takes
 * over without interrupting the same track. Stored data is not trusted.
 * ============================================================ */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { createPlaylistVersion } from '../features/playlists/services/playlistService';
import type { RadioTimelineData } from '../features/radio/timeline/radioTimelineDataStore';
import type { ScheduleEvent, Station, Track } from '../types/domain';

const EPOCH = Date.parse('2026-01-01T00:00:00.000Z');
const ISO = '2026-01-01T00:00:00.000Z';

const station: Station = {
  schemaVersion: 1,
  stationId: 'station-1',
  name: 'My Station',
  publisherName: 'NodeFM',
  ownerAddress: 'Q-owner',
  ownerName: 'Owner',
  timezone: 'UTC',
  defaultRotationPlaylistId: 'rotation',
  defaultRotationPlaylistVersionId: 'rotation-v1',
  stationEpochUtc: ISO,
  messagingEnabled: false,
  tipsEnabled: false,
  createdAt: ISO,
  updatedAt: ISO,
};

const track = (id: string): Track => ({
  schemaVersion: 1,
  trackId: id,
  ownerAddress: 'Q-owner',
  title: `Title ${id}`,
  audio: { service: 'AUDIO', name: 'NodeFM', identifier: `nodefm-audio-${id}` },
  durationMs: 180_000,
  source: 'station-upload',
  createdAt: ISO,
  updatedAt: ISO,
});

function version(ids: string[]) {
  const result = createPlaylistVersion({
    playlistId: 'rotation',
    createdBy: 'Q-owner',
    tracks: ids.map((trackId) => ({ trackId, durationMs: 180_000 })),
  });
  if (!result.ok) throw new Error(result.error);
  return { ...result.version, versionId: 'rotation-v1', createdAt: ISO };
}

const event: ScheduleEvent = {
  schemaVersion: 1,
  eventId: 'show',
  title: 'Show',
  startUtc: new Date(EPOCH + 2 * 3_600_000).toISOString(),
  endUtc: new Date(EPOCH + 3 * 3_600_000).toISOString(),
  source: { type: 'playlist', playlistId: 'rotation', playlistVersionId: 'rotation-v1' },
  createdAt: ISO,
  updatedAt: ISO,
};

function radioData(overrides: Partial<RadioTimelineData> = {}): RadioTimelineData {
  const ids = ['a', 'b', 'c'];
  return {
    station,
    scheduleEvents: [event],
    playlistVersions: { 'rotation-v1': version(ids) },
    dynamicOccurrences: {},
    tracks: Object.fromEntries(ids.map((id) => [id, track(id)])),
    unavailableTrackIds: [],
    unavailablePlaylistVersionIds: [],
    ...overrides,
  };
}

const store = {
  station: { station: null as Station | null, loaded: false, loading: true, error: null },
  data: { data: null as RadioTimelineData | null, loaded: false, loading: false, error: null },
};
let now = EPOCH + 600_000;
vi.mock('../features/radio/hooks/useNowUtcMs', () => ({ useNowUtcMs: () => now }));
vi.mock('../features/station', () => ({ useStation: () => store.station }));
vi.mock('../features/radio/hooks/useRadioTimelineData', () => ({
  useRadioTimelineData: () => ({ ...store.data, refresh: async () => {} }),
}));

import { useRadioTimeline } from '../features/radio/hooks/useRadioTimeline';
import {
  SNAPSHOT_MAX_AGE_MS,
  clearStationSnapshot,
  getStartupSnapshot,
  replaceStationSnapshot,
  resetStartupSnapshot,
} from '../features/radio/timeline/stationSnapshot';

const KEY = 'nodefm.station-snapshot:NodeFM';
const items = new Map<string, string>();

beforeEach(() => {
  items.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
  resetStartupSnapshot();
  now = EPOCH + 600_000;
  store.station = { station: null, loaded: false, loading: true, error: null };
  store.data = { data: null, loaded: false, loading: false, error: null };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetStartupSnapshot();
});

function reopen() {
  resetStartupSnapshot();
  return getStartupSnapshot('NodeFM');
}

describe('station snapshot storage', () => {
  it('returns exactly the stored data on the next visit', () => {
    replaceStationSnapshot('NodeFM', radioData());
    expect(getStartupSnapshot('NodeFM')).toBeNull();
    expect(reopen()).toEqual(JSON.parse(JSON.stringify(radioData())));
  });

  it('ignores a snapshot that is too old or from the future', () => {
    vi.useFakeTimers({ now: EPOCH });
    replaceStationSnapshot('NodeFM', radioData());
    vi.setSystemTime(EPOCH + SNAPSHOT_MAX_AGE_MS + 1);
    expect(reopen()).toBeNull();
    vi.setSystemTime(EPOCH - 1);
    expect(reopen()).toBeNull();
  });

  it.each([
    ['not JSON', () => '{'],
    [
      'another publisher',
      (text: string) => text.replace('"publisherName":"NodeFM"', '"publisherName":"Other"'),
    ],
    ['an invalid track', (text: string) => text.replace('"title":"Title a"', '"title":7')],
    [
      'a swapped track id',
      (text: string) =>
        text.replace('"trackId":"a","ownerAddress"', '"trackId":"x","ownerAddress"'),
    ],
    ['an invalid event', (text: string) => text.replace('"eventId":"show"', '"eventId":null')],
    [
      'another format',
      (text: string) => text.replace('"version":1,"savedAt"', '"version":2,"savedAt"'),
    ],
  ])('rejects %s', (_name, damage) => {
    replaceStationSnapshot('NodeFM', radioData());
    const text = items.get(KEY)!;
    const damaged = damage(text);
    expect(damaged).not.toBe(text);
    items.set(KEY, damaged);
    expect(reopen()).toBeNull();
  });

  it('keeps the earlier snapshot when a load was incomplete', () => {
    replaceStationSnapshot('NodeFM', radioData());
    const before = items.get(KEY);
    replaceStationSnapshot('NodeFM', radioData({ unavailablePlaylistVersionIds: ['x'] }));
    expect(items.get(KEY)).toBe(before);
    clearStationSnapshot('NodeFM');
    expect(items.has(KEY)).toBe(false);
  });

  it('works without storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    });
    expect(() => replaceStationSnapshot('NodeFM', radioData())).not.toThrow();
    expect(reopen()).toBeNull();
  });
});

describe('radio timeline from the snapshot', () => {
  it('shows the live track before the node answers and keeps it when fresh data arrives', () => {
    replaceStationSnapshot('NodeFM', radioData());
    resetStartupSnapshot();
    const hook = renderHook(() => useRadioTimeline());
    const first = hook.result.current;
    expect(first.currentTrack).not.toBeNull();
    expect(first.displayStation?.name).toBe('My Station');
    expect(first.stationLoading).toBe(false);
    // Likes and preparation of next tracks still wait for fresh data.
    expect(first.dataLoaded).toBe(false);

    store.station = { station, loaded: true, loading: false, error: null };
    store.data = { data: radioData(), loaded: true, loading: false, error: null };
    act(() => hook.rerender());
    const fresh = hook.result.current;
    expect(fresh.dataLoaded).toBe(true);
    // Equal values produce the same live context, so the audio is not reloaded.
    expect(fresh.liveState).toEqual(first.liveState);
    expect(JSON.stringify(fresh.playbackCandidates)).toBe(JSON.stringify(first.playbackCandidates));
  });

  it('follows fresh data when the station has changed', () => {
    replaceStationSnapshot('NodeFM', radioData());
    resetStartupSnapshot();
    const hook = renderHook(() => useRadioTimeline());
    store.station = { station, loaded: true, loading: false, error: null };
    store.data = {
      data: radioData({
        playlistVersions: { 'rotation-v1': version(['new']) },
        tracks: { new: track('new') },
      }),
      loaded: true,
      loading: false,
      error: null,
    };
    act(() => hook.rerender());
    expect(hook.result.current.currentTrack?.trackId).toBe('new');
  });

  it('shows nothing from the snapshot when the station no longer exists', () => {
    replaceStationSnapshot('NodeFM', radioData());
    resetStartupSnapshot();
    store.station = { station: null, loaded: true, loading: false, error: null };
    const hook = renderHook(() => useRadioTimeline());
    expect(hook.result.current.liveState).toBeNull();
    expect(hook.result.current.displayStation).toBeNull();
  });
});
