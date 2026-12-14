/* ============================================================
 * NodeFM Station — Radio Timeline Data Store Tests
 *
 * Verifies immutable playlist versions and track metadata are
 * reconstructed from QDN records and invalid data is explicit.
 * ============================================================ */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../qortium/qdn', () => ({
  qdnJsonPublishFileName: (identifier: string) => `${identifier}.json`,
  fetchQdnResourceData: vi.fn(),
  searchQdnResources: vi.fn(),
  publishResource: vi.fn(),
  removeStationResource: vi.fn(),
}));

import { fetchQdnResourceData, searchQdnResources } from '../qortium/qdn';
import { createPlaylistVersion } from '../features/playlists/services/playlistService';
import { getPlaylistVersionQdnIdentifier } from '../features/playlists/services/playlistService';
import { getTrackQdnIdentifier } from '../features/tracks/services/trackService';
import {
  applyTimelineUpdate,
  checkForTimelineUpdate,
  getRadioTimelineData,
  getRadioTimelineDataError,
  getRadioTimelineDataLoaded,
  loadRadioTimelineData,
  resetRadioTimelineData,
} from '../features/radio/timeline/radioTimelineDataStore';
import { resolveLiveState, setNowUtcMsProviderForTests } from '../features/radio/timeline';
import { getScheduleEventQdnIdentifier } from '../features/scheduling/services/scheduleService';
import { QdnResourceReadError } from '../qortium/qdnReadError';
import type { ScheduleEvent, Station } from '../types/domain';

const mockedFetch = vi.mocked(fetchQdnResourceData);
const mockedSearch = vi.mocked(searchQdnResources);

const station: Station = {
  schemaVersion: 1,
  stationId: 'station-1',
  name: 'NodeFM',
  publisherName: 'NodeFM',
  ownerAddress: 'Q-owner',
  ownerName: 'Owner',
  timezone: 'Europe/Helsinki',
  defaultRotationPlaylistId: 'playlist-1',
  defaultRotationPlaylistVersionId: 'version-1',
  stationEpochUtc: '2026-01-01T00:00:00.000Z',
  messagingEnabled: false,
  tipsEnabled: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function makeVersion(
  tracks: Array<{ trackId: string; durationMs: number }> = [
    { trackId: 'track-1', durationMs: 60_000 },
    { trackId: 'track-2', durationMs: 90_000 },
  ],
) {
  const result = createPlaylistVersion({
    playlistId: 'playlist-1',
    createdBy: 'Q-owner',
    tracks,
  });

  if (!result.ok) throw new Error(result.error);
  return { ...result.version, versionId: 'version-1' };
}

function trackPayload(trackId: string, durationMs: number) {
  return {
    trackId,
    ownerAddress: 'Q-owner',
    title: `Track ${trackId}`,
    audio: { service: 'AUDIO', name: 'Owner', identifier: `${trackId}-audio` },
    durationMs,
    source: 'qdn-existing',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('radio timeline data store', () => {
  beforeEach(() => {
    resetRadioTimelineData();
    mockedFetch.mockReset();
    mockedSearch.mockReset();
    mockedSearch.mockResolvedValue([]);
  });

  it('loads the default immutable version and referenced track metadata', async () => {
    const version = makeVersion();
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === getPlaylistVersionQdnIdentifier('version-1')) {
        return version;
      }

      if (ref.identifier === getTrackQdnIdentifier('track-1')) {
        return trackPayload('track-1', 60_000);
      }

      if (ref.identifier === getTrackQdnIdentifier('track-2')) {
        return trackPayload('track-2', 90_000);
      }

      throw new Error(`Unexpected fetch: ${ref.identifier}`);
    });

    await loadRadioTimelineData(station, 'Owner');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineData()).toMatchObject({
      station,
      playlistVersions: {
        'version-1': version,
      },
      scheduleEvents: [],
    });
    expect(Object.keys(getRadioTimelineData()?.tracks ?? {})).toEqual(['track-1', 'track-2']);
  });

  it('records an invalid default version as unavailable and lets the engine report it', async () => {
    const invalidVersion = {
      ...makeVersion(),
      tracks: [{ trackId: 'track-1', durationMs: 0 }],
      totalDurationMs: 0,
    };
    mockedFetch.mockResolvedValue(invalidVersion);

    await loadRadioTimelineData(station, 'Owner');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    const data = getRadioTimelineData()!;
    expect(data.unavailablePlaylistVersionIds).toEqual(['version-1']);
    expect(data.playlistVersions).toEqual({});
    expect(
      resolveLiveState(Date.parse('2026-01-02T00:00:00.000Z'), {
        station,
        scheduleEvents: data.scheduleEvents,
        playlistVersions: data.playlistVersions,
        dynamicOccurrences: data.dynamicOccurrences,
      }),
    ).toMatchObject({ status: 'error', code: 'no-default-playlist-version' });
  });

  it('records transient track read failures as unavailable instead of failing the radio', async () => {
    const version = makeVersion();
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === getPlaylistVersionQdnIdentifier('version-1')) {
        return version;
      }

      throw new Error('Track resource is unavailable.');
    });

    await loadRadioTimelineData(station, 'Owner');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineDataError()).toBeNull();
    expect(getRadioTimelineData()?.unavailableTrackIds).toEqual(['track-1', 'track-2']);
  });

  it('skips a confirmed missing track and continues loading the rest', async () => {
    const version = makeVersion();
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === getPlaylistVersionQdnIdentifier('version-1')) {
        return version;
      }

      if (ref.identifier === getTrackQdnIdentifier('track-1')) {
        throw new Error(
          "QDN error 1401: Couldn't find PUT transaction for name NodeFM, service JSON and identifier nodefm-track-track-1",
        );
      }

      if (ref.identifier === getTrackQdnIdentifier('track-2')) {
        return trackPayload('track-2', 90_000);
      }

      throw new Error(`Unexpected fetch: ${ref.identifier}`);
    });

    await loadRadioTimelineData(station, 'NodeFM');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineDataError()).toBeNull();
    expect(Object.keys(getRadioTimelineData()?.tracks ?? {})).toEqual(['track-2']);
    expect(getRadioTimelineData()?.unavailableTrackIds).toEqual(['track-1']);
  });

  it('records malformed track metadata as unavailable', async () => {
    const version = makeVersion();
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === getPlaylistVersionQdnIdentifier('version-1')) {
        return version;
      }

      if (ref.identifier === getTrackQdnIdentifier('track-1')) {
        return { trackId: 'track-1', title: '', audio: { service: 'AUDIO', name: 'NodeFM' } };
      }

      if (ref.identifier === getTrackQdnIdentifier('track-2')) {
        return trackPayload('track-2', 90_000);
      }

      throw new Error(`Unexpected fetch: ${ref.identifier}`);
    });

    await loadRadioTimelineData(station, 'NodeFM');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineData()?.unavailableTrackIds).toEqual(['track-1']);
    expect(Object.keys(getRadioTimelineData()?.tracks ?? {})).toEqual(['track-2']);
  });

  it('matches the observed listener-submission missing-track identifier', async () => {
    const missingTrackId = 'sub-71a6c130-5c87-4bda-bc96-a2d47ce12226';
    const version = makeVersion([
      { trackId: missingTrackId, durationMs: 56_040 },
      { trackId: 'track-2', durationMs: 90_000 },
    ]);

    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === getPlaylistVersionQdnIdentifier('version-1')) {
        return version;
      }

      if (ref.identifier === getTrackQdnIdentifier(missingTrackId)) {
        throw new Error(
          `QDN error 1401: Couldn't find PUT transaction for name nodefm, service JSON and identifier nodefm-track-sub-71a6c130-5c87-4bda-bc96-a2d47ce12226`,
        );
      }

      if (ref.identifier === getTrackQdnIdentifier('track-2')) {
        return trackPayload('track-2', 90_000);
      }

      throw new Error(`Unexpected fetch: ${ref.identifier}`);
    });

    await loadRadioTimelineData(station, 'NodeFM');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineData()?.unavailableTrackIds).toEqual([missingTrackId]);
  });
});

describe('radio timeline data resilience (A-01)', () => {
  const NOW = Date.parse('2026-03-10T12:00:00.000Z');

  function playlistEvent(
    eventId: string,
    startUtc: string,
    endUtc: string,
    playlistVersionId: string,
  ): ScheduleEvent {
    return {
      schemaVersion: 1,
      eventId,
      title: `Program ${eventId}`,
      startUtc,
      endUtc,
      source: { type: 'playlist', playlistId: 'playlist-1', playlistVersionId },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
  }

  function mockSchedule(events: ScheduleEvent[], missingEventIds: string[] = []) {
    mockedSearch.mockImplementation(async (params) =>
      params.query === 'nodefm-schedule-'
        ? [...events.map((event) => event.eventId), ...missingEventIds].map((eventId) => ({
            service: 'JSON',
            name: 'Owner',
            identifier: getScheduleEventQdnIdentifier(eventId),
          }))
        : [],
    );
  }

  function mockFetch(
    events: ScheduleEvent[],
    versions: Record<string, unknown>,
    missingEventIds: string[] = [],
  ) {
    mockedFetch.mockImplementation(async (ref) => {
      for (const event of events) {
        if (ref.identifier === getScheduleEventQdnIdentifier(event.eventId)) return event;
      }
      for (const eventId of missingEventIds) {
        if (ref.identifier === getScheduleEventQdnIdentifier(eventId)) {
          throw new QdnResourceReadError(
            'NOT_FOUND',
            'This resource was removed from the station.',
          );
        }
      }
      for (const [versionId, version] of Object.entries(versions)) {
        if (ref.identifier === getPlaylistVersionQdnIdentifier(versionId)) {
          if (version instanceof Error) throw version;
          return version;
        }
      }
      if (ref.identifier === getTrackQdnIdentifier('track-1')) {
        return trackPayload('track-1', 60_000);
      }
      if (ref.identifier === getTrackQdnIdentifier('track-2')) {
        return trackPayload('track-2', 90_000);
      }
      throw new Error(`Unexpected fetch: ${ref.identifier}`);
    });
  }

  function liveAt(nowUtcMs: number) {
    const data = getRadioTimelineData()!;
    return resolveLiveState(nowUtcMs, {
      station,
      scheduleEvents: data.scheduleEvents,
      playlistVersions: data.playlistVersions,
      dynamicOccurrences: data.dynamicOccurrences,
    });
  }

  beforeEach(() => {
    resetRadioTimelineData();
    mockedFetch.mockReset();
    mockedSearch.mockReset();
    setNowUtcMsProviderForTests(() => NOW);
    return () => setNowUtcMsProviderForTests(null);
  });

  it('does not fetch versions of long-past events that the timeline can no longer use', async () => {
    const old = playlistEvent(
      'old',
      '2026-03-01T10:00:00.000Z',
      '2026-03-01T11:00:00.000Z',
      'version-old',
    );
    const recent = playlistEvent(
      'recent',
      '2026-03-09T10:00:00.000Z',
      '2026-03-09T11:00:00.000Z',
      'version-1',
    );
    mockSchedule([old, recent]);
    mockFetch([old, recent], { 'version-1': makeVersion() });

    await loadRadioTimelineData(station, 'Owner');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(mockedFetch).not.toHaveBeenCalledWith(
      expect.objectContaining({ identifier: getPlaylistVersionQdnIdentifier('version-old') }),
    );
    expect(liveAt(NOW).status).toBe('ready');
  });

  it('keeps the radio playing when the most recent past event has a failing version', async () => {
    const past = playlistEvent(
      'past',
      '2026-03-09T10:00:00.000Z',
      '2026-03-09T11:00:00.000Z',
      'version-broken',
    );
    mockSchedule([past]);
    mockFetch([past], {
      'version-1': makeVersion(),
      'version-broken': new Error('Data unavailable. Please try again later.'),
    });

    await loadRadioTimelineData(station, 'Owner');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineDataError()).toBeNull();
    expect(getRadioTimelineData()?.unavailablePlaylistVersionIds).toEqual(['version-broken']);
    expect(liveAt(NOW)).toMatchObject({ status: 'ready', live: { mode: 'default-rotation' } });
  });

  it('plays the default rotation during an event whose version fails', async () => {
    const active = playlistEvent(
      'active',
      '2026-03-10T11:00:00.000Z',
      '2026-03-10T13:00:00.000Z',
      'version-broken',
    );
    mockSchedule([active]);
    mockFetch([active], {
      'version-1': makeVersion(),
      'version-broken': new Error('Data unavailable. Please try again later.'),
    });

    await loadRadioTimelineData(station, 'Owner');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineData()?.unavailablePlaylistVersionIds).toEqual(['version-broken']);
    expect(liveAt(NOW)).toMatchObject({ status: 'ready', live: { mode: 'default-rotation' } });
    // After the program ends, default rotation resumes from the same data.
    expect(liveAt(Date.parse('2026-03-10T13:30:00.000Z')).status).toBe('ready');
  });

  describe('a changed program while the app stays open (U-01)', () => {
    const tonight = playlistEvent(
      'tonight',
      '2026-03-10T20:00:00.000Z',
      '2026-03-10T21:00:00.000Z',
      'version-1',
    );
    const running = playlistEvent(
      'running',
      '2026-03-10T11:50:00.000Z',
      '2026-03-10T13:00:00.000Z',
      'version-1',
    );
    const sameStation = async () => station;

    async function loadThenPublish(events: ScheduleEvent[]) {
      mockSchedule([]);
      mockFetch(events, { 'version-1': makeVersion() });
      await loadRadioTimelineData(station, 'Owner');
      mockSchedule(events);
      mockedFetch.mockClear();
    }

    it('adopts a later program at once, reading only the new record', async () => {
      await loadThenPublish([tonight]);
      await checkForTimelineUpdate(sameStation);
      expect(mockedFetch).toHaveBeenCalledTimes(1);
      expect(getRadioTimelineData()?.scheduleEvents).toEqual([]);

      expect(applyTimelineUpdate(NOW)).not.toBeNull();
      expect(getRadioTimelineData()?.scheduleEvents.map((event) => event.eventId)).toEqual([
        'tonight',
      ]);
      expect(applyTimelineUpdate(NOW)).toBeNull();
    });

    it('lets the current track finish before joining a program that already runs', async () => {
      const midTrack = NOW + 20_000;
      setNowUtcMsProviderForTests(() => midTrack);
      await loadThenPublish([running]);
      const before = liveAt(midTrack);
      if (before.status !== 'ready') throw new Error('not ready');
      await checkForTimelineUpdate(sameStation);

      expect(applyTimelineUpdate(midTrack)).toBeNull();
      expect(liveAt(midTrack)).toMatchObject({ live: { mode: 'default-rotation' } });

      const boundary = before.live.trackEndUtcMs - 1_000;
      expect(applyTimelineUpdate(boundary)).not.toBeNull();
      expect(liveAt(boundary)).toMatchObject({ live: { mode: 'scheduled' } });
    });

    it('keeps the working program when the node cannot answer', async () => {
      await loadThenPublish([tonight]);
      const data = getRadioTimelineData();
      mockedSearch.mockRejectedValue(new Error('Node offline'));
      await checkForTimelineUpdate(sameStation);
      await checkForTimelineUpdate(async () => Promise.reject(new Error('Node offline')));
      expect(applyTimelineUpdate(NOW)).toBeNull();
      expect(getRadioTimelineData()).toBe(data);
    });

    it('takes a newer station document and ignores an older one', async () => {
      await loadThenPublish([]);
      await checkForTimelineUpdate(async () => ({
        ...station,
        name: 'Old name',
        updatedAt: '2025-01-01T00:00:00.000Z',
      }));
      expect(applyTimelineUpdate(NOW)).toBeNull();

      await checkForTimelineUpdate(async () => ({
        ...station,
        name: 'New name',
        updatedAt: '2026-03-10T11:00:00.000Z',
      }));
      expect(applyTimelineUpdate(NOW)?.station.name).toBe('New name');
    });

    it('does not adopt a new default playlist that cannot be read yet', async () => {
      await loadThenPublish([]);
      await checkForTimelineUpdate(async () => ({
        ...station,
        defaultRotationPlaylistVersionId: 'version-2',
        updatedAt: '2026-03-10T11:00:00.000Z',
      }));
      expect(applyTimelineUpdate(NOW)).toBeNull();
      expect(liveAt(NOW).status).toBe('ready');
    });
  });

  it('skips a past schedule record confirmed NOT_FOUND', async () => {
    const recent = playlistEvent(
      'recent',
      '2026-03-09T10:00:00.000Z',
      '2026-03-09T11:00:00.000Z',
      'version-1',
    );
    mockSchedule([recent], ['removed']);
    mockFetch([recent], { 'version-1': makeVersion() }, ['removed']);

    await loadRadioTimelineData(station, 'Owner');

    expect(getRadioTimelineDataLoaded()).toBe(true);
    expect(getRadioTimelineData()?.scheduleEvents.map((event) => event.eventId)).toEqual([
      'recent',
    ]);
  });
});

describe('radio timeline data load ordering (B-03)', () => {
  beforeEach(() => {
    resetRadioTimelineData();
    mockedFetch.mockReset();
    mockedSearch.mockReset();
  });

  it('starts schedule and Request Show discovery together', async () => {
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockedSearch.mockImplementation(async (params) => {
      started.push(String(params.query));
      await gate;
      return [];
    });
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === getPlaylistVersionQdnIdentifier('version-1')) return makeVersion();
      return trackPayload(String(ref.identifier).replace('nodefm-track-', ''), 60_000);
    });

    const load = loadRadioTimelineData(station, 'Owner');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toHaveLength(2);
    release();
    await load;
    expect(getRadioTimelineDataLoaded()).toBe(true);
  });

  it('keeps track and unavailable-track order independent of fetch completion order', async () => {
    const version = makeVersion([
      { trackId: 'track-1', durationMs: 60_000 },
      { trackId: 'track-2', durationMs: 60_000 },
      { trackId: 'track-3', durationMs: 60_000 },
      { trackId: 'track-4', durationMs: 60_000 },
    ]);
    mockedSearch.mockResolvedValue([]);
    // Earlier tracks answer later, so completion order is reversed.
    const delays: Record<string, number> = {
      'track-1': 40,
      'track-2': 30,
      'track-3': 20,
      'track-4': 10,
    };
    mockedFetch.mockImplementation(async (ref) => {
      if (ref.identifier === getPlaylistVersionQdnIdentifier('version-1')) return version;
      const trackId = String(ref.identifier).replace('nodefm-track-', '');
      await new Promise((resolve) => setTimeout(resolve, delays[trackId]));
      if (trackId === 'track-1' || trackId === 'track-3') {
        throw new Error('Data unavailable. Please try again later.');
      }
      return trackPayload(trackId, 60_000);
    });

    await loadRadioTimelineData(station, 'Owner');

    const data = getRadioTimelineData()!;
    expect(Object.keys(data.tracks)).toEqual(['track-2', 'track-4']);
    expect(data.unavailableTrackIds).toEqual(['track-1', 'track-3']);
    expect(Object.keys(data.playlistVersions)).toEqual(['version-1']);
  });
});
