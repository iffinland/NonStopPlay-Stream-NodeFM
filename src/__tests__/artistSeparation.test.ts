/* ============================================================
 * NodeFM Station — Artist Separation
 * ============================================================ */

import { describe, expect, it } from 'vitest';
import { createTrackSnapshot } from '../features/playlists/services/playlistService';
import { resolvePlaybackTrackOrder, type TimelineInput } from '../features/radio/timeline';
import { separateArtists } from '../features/radio/timeline/playbackPermutation';
import { shuffleDeterministic } from '../utils/deterministicShuffle';
import type { PlaylistVersionTrack, Station } from '../types/domain';

const track = (trackId: string, artist?: string): PlaylistVersionTrack => ({
  trackId,
  durationMs: 60_000,
  ...(artist ? { artist } : {}),
});
/** `AAB` becomes three tracks; `.` has no artist. */
const tracks = (artists: string) =>
  [...artists].map((artist, index) => track(`${index}`, artist === '.' ? undefined : artist));
const letters = (order: readonly PlaylistVersionTrack[]) =>
  order.map((item) => item.artist ?? '.').join('');
const repeats = (order: readonly PlaylistVersionTrack[]) =>
  order.filter(
    (item, index) => item.artist && item.artist === order[(index || order.length) - 1].artist,
  ).length;

describe('songs of the same artist', () => {
  it('are kept apart in every shuffle when that is possible, also around the loop', () => {
    for (const artists of [
      'AAABBBCCC',
      'AAAABCDE',
      'AABB',
      'AAAAABBCDD',
      'AAA...',
      'ABCDEFGHIJAAAA',
    ]) {
      for (let seed = 0; seed < 200; seed += 1) {
        const shuffled = shuffleDeterministic(tracks(artists), `seed-${seed}`);
        const order = separateArtists(shuffled);
        expect([...order].sort((a, b) => Number(a.trackId) - Number(b.trackId))).toEqual(
          tracks(artists),
        );
        expect(`${letters(shuffled)} ${letters(order)} ${repeats(order)}`).toMatch(/ 0$/);
      }
    }
  });

  it('do not move in an order that is already good', () => {
    const good = tracks('ABCABDC.');
    expect(separateArtists(good)).toEqual(good);
  });

  it('are spread as far as possible when one artist has most songs', () => {
    expect(letters(separateArtists(tracks('AAAAB')))).toMatch(/^A+BA+$/);
    expect(letters(separateArtists(tracks('AAA')))).toBe('AAA');
    expect(separateArtists([])).toEqual([]);
  });

  it('are recognised despite guests, letter case and spaces', () => {
    const order = separateArtists([
      track('1', 'Hayit Murat'),
      track('2', ' hayit murat & Adik'),
      track('3', 'HAYIT MURAT feat. X'),
      track('4', 'Other'),
      track('5', 'Third, Hayit Murat'),
      track('6', 'Fourth'),
    ]);
    const isMurat = order.map((item) => /^ ?hayit/i.test(item.artist!));
    expect(isMurat.some((same, index) => same && isMurat[(index || isMurat.length) - 1])).toBe(
      false,
    );
  });

  it('handles a large library quickly', () => {
    const many = Array.from({ length: 5_000 }, (_, index) =>
      track(`${index}`, `Artist ${index % 700}`),
    );
    const startedAt = performance.now();
    expect(repeats(separateArtists(shuffleDeterministic(many, 'seed')))).toBe(0);
    expect(performance.now() - startedAt).toBeLessThan(2_000);
  });
});

describe('the order on air', () => {
  const input = (versionTracks: PlaylistVersionTrack[]): TimelineInput => ({
    station: {
      stationId: 's',
      defaultRotationPlaylistId: 'p',
      defaultRotationPlaylistVersionId: 'v',
      stationEpochUtc: '2026-01-01T00:00:00.000Z',
    } as Station,
    scheduleEvents: [],
    playlistVersions: {
      v: {
        schemaVersion: 1,
        playlistId: 'p',
        versionId: 'v',
        versionNumber: 1,
        createdBy: 'o',
        createdAt: '2026-01-01T00:00:00.000Z',
        tracks: versionTracks,
        totalDurationMs: versionTracks.length * 60_000,
      },
    },
    dynamicOccurrences: {},
  });
  const orderOf = (ctx: TimelineInput) => {
    const result = resolvePlaybackTrackOrder(Date.parse('2026-01-01T00:00:30.000Z'), ctx);
    if (result.status !== 'ready') throw new Error(result.message);
    return result.order.tracks;
  };

  it('uses the artists stored in the version, and one order object', () => {
    const ctx = input(tracks('AAAABBBCCD'));
    expect(repeats(orderOf(ctx))).toBe(0);
    expect(orderOf(ctx)).toBe(orderOf(ctx));
    // Another listener loads its own copy and must get the same order.
    expect(orderOf(structuredClone(ctx))).toEqual(orderOf(ctx));
  });

  it('stores the artist with a published version', () => {
    expect(
      createTrackSnapshot([
        { trackId: 'a', durationMs: 5, artist: ' Name ' },
        { trackId: 'b', durationMs: 5, artist: ' ' },
      ]),
    ).toEqual([
      { trackId: 'a', durationMs: 5, artist: 'Name' },
      { trackId: 'b', durationMs: 5 },
    ]);
  });
});
