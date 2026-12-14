/* ============================================================
 * NodeFM Station — Radio Timeline Equivalence Tests (B-05)
 *
 * The production engine memoizes schedule preparation, version
 * validity, durations and permutations. These tests compare it with a
 * verbatim copy of the previous uncached engine across representative
 * fixtures and a dense sweep of timestamps, including repeated calls
 * that hit the caches, and prove the outputs are identical.
 *
 * A program without a usable lineup is left out: it now falls back to the
 * default rotation on purpose (see radioTimeline.test.ts). Upcoming tracks
 * are checked against the live state instead: the previous version left out
 * the first track after a program, and ignored a program start.
 * ============================================================ */

import { describe, expect, it } from 'vitest';
import { createPlaylistVersion } from '../features/playlists/services/playlistService';
import * as optimized from '../features/radio/timeline/RadioTimelineEngine';
import * as reference from './support/radioTimelineEngineReference';
import type { TimelineInput } from '../features/radio/timeline';
import type {
  DynamicProgramOccurrence,
  PlaylistVersion,
  ScheduleEvent,
  Station,
} from '../types/domain';

const EPOCH = Date.parse('2026-01-01T00:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();

function version(
  playlistId: string,
  versionId: string,
  trackCount: number,
  durationMs = 61_000,
): PlaylistVersion {
  const result = createPlaylistVersion({
    playlistId,
    createdBy: 'owner',
    tracks: Array.from({ length: trackCount }, (_, index) => ({
      trackId: `${versionId}-t${index}`,
      durationMs: durationMs + index * 7_000,
    })),
  });
  if (!result.ok) throw new Error(result.error);
  return { ...result.version, versionId, createdAt: '2026-01-01T00:00:00.000Z' };
}

const station: Station = {
  schemaVersion: 1,
  stationId: 'station-1',
  name: 'NodeFM Test',
  publisherName: 'NodeFM',
  ownerAddress: 'owner-address',
  ownerName: 'Owner',
  timezone: 'Europe/Helsinki',
  defaultRotationPlaylistId: 'default-playlist',
  defaultRotationPlaylistVersionId: 'default-version',
  stationEpochUtc: '2026-01-01T00:00:00.000Z',
  messagingEnabled: false,
  tipsEnabled: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function playlistEvent(
  eventId: string,
  startMs: number,
  endMs: number,
  playlistId = 'scheduled-playlist',
  playlistVersionId = 'scheduled-version',
): ScheduleEvent {
  return {
    schemaVersion: 1,
    eventId,
    title: `Program ${eventId}`,
    startUtc: iso(startMs),
    endUtc: iso(endMs),
    source: { type: 'playlist', playlistId, playlistVersionId },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const defaultVersion = version('default-playlist', 'default-version', 23);
const scheduledVersion = version('scheduled-playlist', 'scheduled-version', 9, 45_000);
const otherVersion = version('other-playlist', 'other-version', 5, 30_000);
const HOUR = 3_600_000;

const occurrence: DynamicProgramOccurrence = {
  schemaVersion: 1,
  occurrenceId: 'occurrence-1',
  programDefinitionId: 'request-show-1',
  scheduleEventId: 'dynamic-event',
  startUtc: iso(EPOCH + 9 * HOUR),
  endUtc: iso(EPOCH + 10 * HOUR),
  generatedAt: '2026-01-01T00:00:00.000Z',
  tracks: [
    { trackId: 'L1', durationMs: 120_000, source: 'liked' },
    { trackId: 'F1', durationMs: 150_000, source: 'fallback' },
    { trackId: 'F2', durationMs: 90_000, source: 'fallback' },
  ],
  seed: 'deterministic-seed',
};

function input(overrides: Partial<TimelineInput> = {}): TimelineInput {
  return {
    station,
    scheduleEvents: [],
    playlistVersions: {
      'default-version': defaultVersion,
      'scheduled-version': scheduledVersion,
      'other-version': otherVersion,
    },
    dynamicOccurrences: {},
    ...overrides,
  };
}

const scenarios: Record<string, TimelineInput> = {
  'default rotation only': input(),
  'past, active and future programs with a dynamic show': input({
    scheduleEvents: [
      playlistEvent(
        'future',
        EPOCH + 12 * HOUR,
        EPOCH + 13 * HOUR,
        'other-playlist',
        'other-version',
      ),
      playlistEvent('morning', EPOCH + 2 * HOUR, EPOCH + 3 * HOUR),
      playlistEvent(
        'noon',
        EPOCH + 5 * HOUR,
        EPOCH + 5.5 * HOUR,
        'other-playlist',
        'other-version',
      ),
      {
        ...playlistEvent('dynamic-event', EPOCH + 9 * HOUR, EPOCH + 10 * HOUR),
        source: { type: 'dynamic-program', programDefinitionId: 'request-show-1' },
      },
      playlistEvent('back-to-back', EPOCH + 3 * HOUR, EPOCH + 4 * HOUR),
    ],
    dynamicOccurrences: { 'occurrence-1': occurrence },
  }),
  'overlapping schedule': input({
    scheduleEvents: [
      playlistEvent('a', EPOCH + 2 * HOUR, EPOCH + 4 * HOUR),
      playlistEvent('b', EPOCH + 3 * HOUR, EPOCH + 5 * HOUR),
    ],
  }),
  'malformed event interval': input({
    scheduleEvents: [
      playlistEvent('ok', EPOCH + 2 * HOUR, EPOCH + 3 * HOUR),
      { ...playlistEvent('bad', EPOCH + 4 * HOUR, EPOCH + 5 * HOUR), endUtc: 'not-a-date' },
    ],
  }),
  'invalid default version': input({
    playlistVersions: {
      'default-version': { ...defaultVersion, totalDurationMs: 1 },
    },
  }),
  'missing default version': input({ playlistVersions: {} }),
  'no station': input({ station: null }),
};

function sweep(): number[] {
  const points: number[] = [];
  for (let ms = EPOCH - HOUR; ms <= EPOCH + 14 * HOUR; ms += 97_003) points.push(ms);
  // Exact program boundaries and their neighbours.
  for (const hour of [2, 3, 4, 5, 5.5, 9, 10, 12, 13]) {
    const boundary = EPOCH + hour * HOUR;
    points.push(boundary - 1, boundary, boundary + 1);
  }
  return points;
}

function outputs(engine: typeof optimized, nowUtcMs: number, ctx: TimelineInput) {
  return {
    live: engine.resolveLiveState(nowUtcMs, ctx),
    order: engine.resolvePlaybackTrackOrder(nowUtcMs, ctx),
    upcomingNone: engine.getUpcomingTracks(nowUtcMs, 0, ctx),
    current: engine.getCurrentScheduleEvent(nowUtcMs, ctx),
  };
}

describe('optimized radio timeline engine equivalence (B-05)', () => {
  for (const [name, ctx] of Object.entries(scenarios)) {
    it(`matches the previous implementation: ${name}`, () => {
      const points = sweep();
      // Two passes: the second runs entirely on warm caches.
      for (let pass = 0; pass < 2; pass += 1) {
        for (const nowUtcMs of points) {
          expect(outputs(optimized, nowUtcMs, ctx)).toEqual(
            outputs(reference as unknown as typeof optimized, nowUtcMs, ctx),
          );
        }
      }
    });
  }

  it('lists exactly the tracks that will be live next', () => {
    const ctx = scenarios['past, active and future programs with a dynamic show'];
    for (const nowUtcMs of sweep()) {
      const upcoming = optimized.getUpcomingTracks(nowUtcMs, 5, ctx);
      if (upcoming.status !== 'ready') throw new Error('Expected upcoming tracks.');
      expect(upcoming.tracks).toHaveLength(5);
      let previous = optimized.resolveLiveState(nowUtcMs, ctx);
      for (const track of upcoming.tracks) {
        // Nothing changes until just before, and then this track starts.
        const before = optimized.resolveLiveState(track.expectedStartUtcMs - 1, ctx);
        const at = optimized.resolveLiveState(track.expectedStartUtcMs, ctx);
        if (before.status !== 'ready' || at.status !== 'ready' || previous.status !== 'ready') {
          throw new Error('Expected a live track.');
        }
        expect(before.live.trackStartUtcMs).toBe(previous.live.trackStartUtcMs);
        expect(at.live).toMatchObject({ trackId: track.trackId, offsetMs: 0 });
        previous = at;
      }
    }
  });

  it('produces identical output for a structurally equal but new input object', () => {
    const ctx = scenarios['past, active and future programs with a dynamic show'];
    const copy = structuredClone(ctx);
    for (const nowUtcMs of sweep()) {
      expect(outputs(optimized, nowUtcMs, copy)).toEqual(outputs(optimized, nowUtcMs, ctx));
    }
  });

  it('reuses one permutation per seed while returning equal playback orders', () => {
    const ctx = scenarios['past, active and future programs with a dynamic show'];
    const now = EPOCH + 2.5 * HOUR;
    const first = optimized.resolvePlaybackTrackOrder(now, ctx);
    const second = optimized.resolvePlaybackTrackOrder(now + 1_000, ctx);
    expect(first.status).toBe('ready');
    if (first.status !== 'ready' || second.status !== 'ready') return;
    expect(second.order.tracks).toBe(first.order.tracks);
    expect(Object.isFrozen(first.order.tracks)).toBe(true);
  });
});
