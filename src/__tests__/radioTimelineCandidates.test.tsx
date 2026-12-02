// @vitest-environment jsdom

/* ============================================================
 * NodeFM Station — Stable Playback Candidates (B-07)
 *
 * useRadioTimeline must keep one playbackCandidates array per playback
 * source and loop, so the live player's effects do not re-run on every
 * one-second clock tick.
 * ============================================================ */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { createPlaylistVersion } from '../features/playlists/services/playlistService';
import type { RadioTimelineData } from '../features/radio/timeline/radioTimelineDataStore';
import type { ScheduleEvent, Station, Track } from '../types/domain';

const EPOCH = Date.parse('2026-01-01T00:00:00.000Z');
const HOUR = 3_600_000;

const station: Station = {
  schemaVersion: 1,
  stationId: 'station-1',
  name: 'NodeFM',
  publisherName: 'NodeFM',
  ownerAddress: 'Q-owner',
  ownerName: 'Owner',
  timezone: 'UTC',
  defaultRotationPlaylistId: 'default-playlist',
  defaultRotationPlaylistVersionId: 'default-version',
  stationEpochUtc: '2026-01-01T00:00:00.000Z',
  messagingEnabled: false,
  tipsEnabled: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function version(playlistId: string, versionId: string, count: number) {
  const result = createPlaylistVersion({
    playlistId,
    createdBy: 'Q-owner',
    tracks: Array.from({ length: count }, (_, index) => ({
      trackId: `${versionId}-${index}`,
      durationMs: 180_000,
    })),
  });
  if (!result.ok) throw new Error(result.error);
  return { ...result.version, versionId };
}

const scheduled: ScheduleEvent = {
  schemaVersion: 1,
  eventId: 'show',
  title: 'Show',
  startUtc: new Date(EPOCH + 2 * HOUR).toISOString(),
  endUtc: new Date(EPOCH + 3 * HOUR).toISOString(),
  source: { type: 'playlist', playlistId: 'show-playlist', playlistVersionId: 'show-version' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const data: RadioTimelineData = {
  station,
  scheduleEvents: [scheduled],
  playlistVersions: {
    'default-version': version('default-playlist', 'default-version', 12),
    'show-version': version('show-playlist', 'show-version', 6),
  },
  dynamicOccurrences: {},
  tracks: {} as Record<string, Track>,
  unavailableTrackIds: [],
  unavailablePlaylistVersionIds: [],
};

let now = EPOCH;
vi.mock('../features/radio/hooks/useNowUtcMs', () => ({ useNowUtcMs: () => now }));
vi.mock('../features/station', () => ({
  useStation: () => ({ station, loaded: true, loading: false, error: null }),
}));
const refresh = async () => {};
vi.mock('../features/radio/hooks/useRadioTimelineData', () => ({
  useRadioTimelineData: () => ({ data, loaded: true, loading: false, error: null, refresh }),
}));

import { useRadioTimeline } from '../features/radio/hooks/useRadioTimeline';

afterEach(() => cleanup());

describe('stable playback candidates (B-07)', () => {
  it('keeps one candidates array across clock ticks and changes it on a source change', () => {
    now = EPOCH + 10 * 60_000;
    const { result, rerender } = renderHook(() => useRadioTimeline());
    const first = result.current.playbackCandidates;
    expect(first.length).toBe(12);

    for (let second = 1; second <= 30; second += 1) {
      now = EPOCH + 10 * 60_000 + second * 1_000;
      rerender();
      expect(result.current.playbackCandidates).toBe(first);
    }
    // The clock-driven parts still update.
    expect(result.current.nowUtcMs).toBe(EPOCH + 10 * 60_000 + 30_000);

    // The scheduled show becomes active: a real source transition.
    now = EPOCH + 2 * HOUR + 60_000;
    rerender();
    const show = result.current.playbackCandidates;
    expect(show).not.toBe(first);
    expect(show.map((candidate) => candidate.trackId).sort()).toEqual(
      Array.from({ length: 6 }, (_, index) => `show-version-${index}`).sort(),
    );

    now += 1_000;
    rerender();
    expect(result.current.playbackCandidates).toBe(show);
  });
});
