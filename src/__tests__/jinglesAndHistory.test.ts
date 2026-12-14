/* ============================================================
 * NodeFM Station — Jingles and Recently Played
 * ============================================================ */

import { describe, expect, it } from 'vitest';
import {
  getRecentTracks,
  resolveLiveState,
  resolvePlaybackTrackOrder,
  type TimelineInput,
} from '../features/radio/timeline';
import {
  deserializeStationFromQdn,
  editStation,
  isStationJingles,
} from '../features/station/services/stationService';
import { findTrackUsage } from '../features/library/services/trackUsage';
import { getRequestShowTracks } from '../features/dynamic-programs/request-show/eligibleTracks';
import type { PlaylistVersion, ScheduleEvent, Station, Track } from '../types/domain';

const EPOCH = Date.parse('2026-01-01T00:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const MINUTE = 60_000;

function version(id: string, count: number): PlaylistVersion {
  return {
    schemaVersion: 1,
    playlistId: `${id}-playlist`,
    versionId: id,
    versionNumber: 1,
    createdBy: 'owner',
    createdAt: iso(EPOCH),
    tracks: Array.from({ length: count }, (_, index) => ({
      trackId: `${id}-${index}`,
      durationMs: MINUTE,
    })),
    totalDurationMs: count * MINUTE,
  };
}

const jingles = {
  playlistId: 'jingle-playlist',
  everyTracks: 2,
  tracks: [
    { trackId: 'j-0', durationMs: 5_000 },
    { trackId: 'j-1', durationMs: 5_000 },
  ],
};

const station: Station = {
  schemaVersion: 1,
  stationId: 'station-1',
  name: 'Test',
  publisherName: 'NodeFM',
  ownerAddress: 'owner',
  timezone: 'UTC',
  defaultRotationPlaylistId: 'default-playlist',
  defaultRotationPlaylistVersionId: 'default',
  stationEpochUtc: iso(EPOCH),
  messagingEnabled: false,
  tipsEnabled: false,
  createdAt: iso(EPOCH),
  updatedAt: iso(EPOCH),
};

const program = (overrides: Partial<ScheduleEvent> = {}): ScheduleEvent => ({
  schemaVersion: 1,
  eventId: 'event-1',
  title: 'Program',
  startUtc: iso(EPOCH + 10 * MINUTE),
  endUtc: iso(EPOCH + 13 * MINUTE),
  source: { type: 'playlist', playlistId: 'show-playlist', playlistVersionId: 'show' },
  createdAt: iso(EPOCH),
  updatedAt: iso(EPOCH),
  ...overrides,
});

const input = (overrides: Partial<TimelineInput> = {}): TimelineInput => ({
  station,
  scheduleEvents: [],
  playlistVersions: { default: version('default', 7), show: version('show', 5) },
  dynamicOccurrences: {},
  ...overrides,
});

const orderAt = (ms: number, ctx: TimelineInput) => {
  const result = resolvePlaybackTrackOrder(ms, ctx);
  if (result.status !== 'ready') throw new Error(result.message);
  return result.order.tracks;
};
const isJingle = (track: { trackId: string }) => track.trackId.startsWith('j-');

describe('station jingles', () => {
  const withJingles = { ...station, jingles };

  it('adds one after every given number of songs and keeps the song order', () => {
    const plain = orderAt(EPOCH, input());
    const mixed = orderAt(EPOCH, input({ station: withJingles }));
    expect(mixed.map((track) => (isJingle(track) ? 'J' : 's')).join('')).toBe('ssJssJssJs');
    expect(mixed.filter((track) => !isJingle(track))).toEqual(plain);
    // Both jingles are used before the first one returns.
    const used = mixed.filter(isJingle).map((track) => track.trackId);
    expect(new Set(used.slice(0, 2)).size).toBe(2);
    expect(used[2]).toBe(used[0]);
  });

  it('keeps one order object, so the player does not reload', () => {
    const ctx = input({ station: withJingles });
    expect(orderAt(EPOCH + 1_000, ctx)).toBe(orderAt(EPOCH + 2_000, ctx));
  });

  it('gives a short playlist one jingle at its end', () => {
    const ctx = input({ station: { ...station, jingles: { ...jingles, everyTracks: 20 } } });
    const order = orderAt(EPOCH, ctx);
    expect(order).toHaveLength(8);
    expect(isJingle(order[7])).toBe(true);
  });

  it('is part of shuffled programs, but not of programs played as listed', () => {
    const at = EPOCH + 11 * MINUTE;
    const shuffled = input({ station: withJingles, scheduleEvents: [program()] });
    expect(orderAt(at, shuffled).filter(isJingle)).toHaveLength(2);
    const listed = input({
      station: withJingles,
      scheduleEvents: [
        program({
          source: {
            type: 'playlist',
            playlistId: 'show-playlist',
            playlistVersionId: 'show',
            playbackOrder: 'listed',
          },
        }),
      ],
    });
    expect(orderAt(at, listed).filter(isJingle)).toEqual([]);
  });

  it('validates the setting, and ignores a damaged one instead of the station', () => {
    expect(isStationJingles(jingles)).toBe(true);
    for (const bad of [
      { ...jingles, everyTracks: 0 },
      { ...jingles, tracks: [] },
      { ...jingles, tracks: [{ trackId: 'x', durationMs: -1 }] },
    ]) {
      expect(isStationJingles(bad)).toBe(false);
      expect(deserializeStationFromQdn({ ...station, jingles: bad })).toEqual(station);
      expect(() => editStation(station, { jingles: bad })).toThrow(/jingles/);
    }
    expect(deserializeStationFromQdn(withJingles)).toEqual(withJingles);
    // Put on Air keeps them; the settings page can remove them.
    expect(editStation(withJingles, { name: 'New' }).jingles).toEqual(jingles);
    expect(JSON.stringify(editStation(withJingles, { jingles: undefined }))).not.toContain('j-0');
  });

  it('keeps jingles out of Request Shows and reports their use', () => {
    const tracks = ['j-0', 'song'].map((trackId) => ({ trackId, durationMs: MINUTE }) as Track);
    expect(getRequestShowTracks(tracks, withJingles).map((track) => track.trackId)).toEqual([
      'song',
    ]);
    expect(getRequestShowTracks(tracks, null)).toHaveLength(2);
    expect(
      findTrackUsage({
        trackId: 'j-0',
        station: withJingles,
        playlists: [],
        getVersions: () => [],
        scheduleEvents: [],
        occurrences: [],
        nowUtcMs: EPOCH,
      }),
    ).toEqual(['Station jingles, played between the songs']);
  });
});

describe('recently played', () => {
  const liveStart = (ms: number, ctx: TimelineInput) => {
    const result = resolveLiveState(ms, ctx);
    if (result.status !== 'ready') throw new Error(result.message);
    return result.live.trackStartUtcMs;
  };

  it('lists what was live before, newest first, across a program', () => {
    const ctx = input({ scheduleEvents: [program()] });
    const recent = getRecentTracks(liveStart(EPOCH + 14.5 * MINUTE, ctx), 5, ctx);
    expect(recent.map((item) => item.startedUtcMs - EPOCH)).toEqual(
      [13, 12, 11, 10, 9].map((minute) => minute * MINUTE),
    );
    for (const item of recent) {
      expect(resolveLiveState(item.startedUtcMs, ctx)).toMatchObject({
        live: { trackId: item.trackId, offsetMs: 0 },
      });
    }
    expect(recent.map((item) => item.programTitle)).toEqual([
      undefined,
      'Program',
      'Program',
      'Program',
      undefined,
    ]);
  });

  it('stops where the program or the station was changed later', () => {
    const changedStation = input({ station: { ...station, updatedAt: iso(EPOCH + 3 * MINUTE) } });
    expect(getRecentTracks(EPOCH + 5 * MINUTE, 5, changedStation)).toHaveLength(2);
    const changedEvent = input({
      scheduleEvents: [program({ updatedAt: iso(EPOCH + 11 * MINUTE) })],
    });
    expect(
      getRecentTracks(EPOCH + 13 * MINUTE, 5, changedEvent).map((item) => item.startedUtcMs),
    ).toEqual([EPOCH + 12 * MINUTE, EPOCH + 11 * MINUTE]);
  });

  it('does not guess when an earlier playlist is not loaded, or before the first start', () => {
    const ctx = input({
      scheduleEvents: [program()],
      playlistVersions: { default: version('default', 7) },
    });
    expect(getRecentTracks(EPOCH + 13 * MINUTE, 5, ctx)).toEqual([]);
    expect(getRecentTracks(EPOCH + 14 * MINUTE, 5, ctx)).toEqual([]);
    expect(getRecentTracks(EPOCH + 2 * MINUTE, 5, input())).toHaveLength(2);
    expect(getRecentTracks(EPOCH, 5, input())).toEqual([]);
  });
});
