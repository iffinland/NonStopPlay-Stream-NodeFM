/* ============================================================
 * NodeFM Station — Schedule page, listener activity, effects,
 * downloads and playlist drafts from published playlists.
 * ============================================================ */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatScheduleRangeTitle,
  localDateOf,
  programsByDay,
  scheduleViewDays,
  shiftScheduleAnchor,
} from '../features/schedule-view/scheduleCalendar';
import { summarizeListenerActivity } from '../features/admin-dashboard/listenerActivity';
import {
  isChristmasSeason,
  programOnAir,
  resetStageEffectsPreference,
  resolveStageEffects,
  setStageEffectsEnabled,
} from '../features/effects/stageEffects';
import { trackDownloadFileName } from '../features/tracks/services/trackDownload';
import { draftFromPublishedListenerPlaylist } from '../features/listener-playlists/services/listenerPlaylistService';
import { compileScheduleRecurrence } from '../features/scheduling/services/recurrenceCompiler';
import {
  createScheduleEvent,
  createScheduleRecurrence,
  editScheduleEvent,
} from '../features/scheduling/services/scheduleService';
import {
  deserializeStationFromQdn,
  isStationEffects,
} from '../features/station/services/stationService';
import type { Playlist, PlaylistVersion } from '../types/domain';

const TZ = 'Europe/Tallinn';

describe('schedule calendar', () => {
  it('shows Monday to Sunday for a week and every day of a month', () => {
    expect(scheduleViewDays('week', '2026-12-18')).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    const february = scheduleViewDays('month', '2027-02-10');
    expect(february).toHaveLength(28);
    expect(february[0]).toBe('2027-02-01');
    expect(scheduleViewDays('day', '2026-12-18')).toEqual(['2026-12-18']);
  });

  it('moves by a day, a week or a month', () => {
    expect(shiftScheduleAnchor('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftScheduleAnchor('week', '2026-12-18', -1)).toBe('2026-12-11');
    expect(shiftScheduleAnchor('month', '2026-12-18', 1)).toBe('2027-01-01');
    expect(shiftScheduleAnchor('month', '2026-01-31', -1)).toBe('2025-12-01');
  });

  it('puts a program on every local day it runs on', () => {
    const events = [
      // 23:00–01:00 Tallinn time (UTC+2 in December).
      {
        eventId: 'night',
        startUtc: '2026-12-18T21:00:00.000Z',
        endUtc: '2026-12-18T23:00:00.000Z',
      },
      { eventId: 'noon', startUtc: '2026-12-19T10:00:00.000Z', endUtc: '2026-12-19T11:00:00.000Z' },
    ];
    const days = programsByDay(events, ['2026-12-18', '2026-12-19', '2026-12-20'], TZ);
    expect(days.map((day) => day.events.map((event) => event.eventId))).toEqual([
      ['night'],
      ['night', 'noon'],
      [],
    ]);
    expect(localDateOf(Date.parse('2026-12-18T22:30:00.000Z'), TZ)).toBe('2026-12-19');
  });

  it('titles a view', () => {
    expect(
      formatScheduleRangeTitle('month', scheduleViewDays('month', '2026-12-01'), 'en-GB'),
    ).toBe('December 2026');
  });
});

describe('listener activity', () => {
  const NOW = Date.parse('2026-12-18T12:00:00.000Z');
  const MIDNIGHT = Date.parse('2026-12-18T00:00:00.000Z');
  const DAY = 86_400_000;

  it('counts each account once per period and leaves the station out', () => {
    const counts = summarizeListenerActivity(
      [
        { account: 'Alice', atMs: NOW - 1000, kind: 'like' },
        { account: 'alice', atMs: NOW - 2000, kind: 'playlist' },
        { account: 'Bob', atMs: NOW - 3 * DAY, kind: 'submission' },
        { account: 'Carol', atMs: NOW - 20 * DAY, kind: 'like' },
        { account: 'Dave', atMs: NOW - 90 * DAY, kind: 'like' },
        { account: 'NodeFM', atMs: NOW, kind: 'like' },
      ],
      NOW,
      MIDNIGHT,
      ['NodeFM'],
    );
    expect(counts).toEqual({
      today: 1,
      week: 2,
      month: 3,
      allTime: 4,
      monthByKind: { like: 2, submission: 1, playlist: 1 },
    });
  });
});

describe('stage effects', () => {
  beforeEach(() => resetStageEffectsPreference());

  it('knows the Christmas season', () => {
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 6))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 7))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 10, 30))).toBe(false);
  });

  it('lets a program replace or switch off the default effect', () => {
    const effects = { christmasLights: 'season' as const, defaultEffect: 'neon' as const };
    const december = new Date(2026, 11, 18);
    expect(resolveStageEffects(effects, undefined, december)).toEqual({
      christmasLights: true,
      show: 'neon',
    });
    expect(resolveStageEffects(effects, { effect: 'lasers' }, december).show).toBe('lasers');
    expect(resolveStageEffects(effects, { effect: 'none' }, december).show).toBeNull();
    // An effect from a newer version is ignored, not an error.
    expect(
      resolveStageEffects(effects, { effect: 'fireworks' as never }, new Date(2027, 1, 1)),
    ).toEqual({ christmasLights: false, show: 'neon' });
    expect(resolveStageEffects(undefined, undefined, december)).toEqual({
      christmasLights: false,
      show: null,
    });
  });

  it('finds the program on air', () => {
    const events = [
      { startUtc: '2026-12-18T10:00:00.000Z', endUtc: '2026-12-18T11:00:00.000Z', id: 'a' },
    ];
    expect(programOnAir(events, Date.parse('2026-12-18T10:30:00.000Z'))?.id).toBe('a');
    expect(programOnAir(events, Date.parse('2026-12-18T11:00:00.000Z'))).toBeUndefined();
  });

  it('remembers the listener switch', () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    try {
      setStageEffectsEnabled(false);
      expect(stored.get('nodefm-stage-effects')).toBe('off');
      setStageEffectsEnabled(true);
      expect(stored.get('nodefm-stage-effects')).toBe('on');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps a program effect through recurrence, edit and station records', () => {
    const recurrence = createScheduleRecurrence({
      ownerAddress: 'Q-owner',
      title: 'Rock',
      source: { type: 'playlist', playlistId: 'p', playlistVersionId: 'v' },
      timezone: TZ,
      frequency: 'daily',
      localStartTime: '20:00',
      durationMs: 3_600_000,
      activeFromLocalDate: '2026-12-20',
      activeUntilLocalDate: '2026-12-21',
      effect: 'lasers',
    });
    const compiled = compileScheduleRecurrence(recurrence, Date.parse('2026-12-18T00:00:00Z'));
    expect(compiled.ok && compiled.events.every((event) => event.effect === 'lasers')).toBe(true);

    const event = createScheduleEvent({
      startUtc: '2026-12-20T18:00:00.000Z',
      endUtc: '2026-12-20T19:00:00.000Z',
      source: { type: 'playlist', playlistId: 'p', playlistVersionId: 'v' },
      effect: 'spotlights',
    });
    expect(event.effect).toBe('spotlights');
    const reset = editScheduleEvent(event, { effect: undefined });
    expect(JSON.parse(JSON.stringify(reset)).effect).toBeUndefined();

    expect(isStationEffects({ christmasLights: 'on' })).toBe(true);
    expect(isStationEffects({ christmasLights: 'blink' })).toBe(false);
  });

  it('drops unusable station effects instead of the station', () => {
    const station = deserializeStationFromQdn({
      schemaVersion: 1,
      stationId: 's',
      name: 'NodeFM',
      publisherName: 'NodeFM',
      ownerAddress: 'Q-owner',
      timezone: TZ,
      defaultRotationPlaylistId: 'p',
      defaultRotationPlaylistVersionId: 'v',
      stationEpochUtc: '2026-01-01T00:00:00.000Z',
      messagingEnabled: false,
      tipsEnabled: false,
      effects: { christmasLights: 'strobe' },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(station).not.toBeNull();
    expect(station?.effects).toBeUndefined();
  });
});

describe('downloading a track', () => {
  it('names the file after the artist and title', () => {
    expect(trackDownloadFileName({ title: 'Boys', artist: 'Sabrina' }, 'audio/mpeg')).toBe(
      'Sabrina - Boys.mp3',
    );
    expect(trackDownloadFileName({ title: 'A/B: "Live"?' }, 'audio/ogg; codecs=opus')).toBe(
      'A B Live.ogg',
    );
    expect(trackDownloadFileName({ title: '  ' }, 'application/octet-stream')).toBe('track.mp3');
  });
});

describe('a draft from a published listener playlist', () => {
  it('keeps the tracks the station library still has, in order', () => {
    const playlist = {
      playlistId: 'pl',
      title: 'Mix',
      visibility: 'public',
      createdAt: '2026-12-01T00:00:00.000Z',
    } as Playlist;
    const version = {
      tracks: [
        { trackId: 't2', durationMs: 2 },
        { trackId: 'gone', durationMs: 1 },
        { trackId: 't1', durationMs: 1 },
      ],
    } as PlaylistVersion;
    const library = new Map([
      ['t1', { trackId: 't1', durationMs: 1000, title: 'One' }],
      ['t2', { trackId: 't2', durationMs: 2000, title: 'Two', artist: 'B' }],
    ]);
    const draft = draftFromPublishedListenerPlaylist(playlist, version, library, {
      ownerName: 'me',
      ownerAddress: 'Q-me',
    });
    expect(draft.entries.map((entry) => entry.kind === 'canonical-track' && entry.trackId)).toEqual(
      ['t2', 't1'],
    );
    expect(draft.title).toBe('Mix');
  });
});
