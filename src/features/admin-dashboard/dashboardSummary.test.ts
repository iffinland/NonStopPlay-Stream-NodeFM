import { describe, expect, it } from 'vitest';
import {
  getPendingSubmissionCount,
  getPublishedPlaylistCount,
  getRequestShowsWithoutLineup,
  resolveDashboardCount,
} from './dashboardSummary';
import type { Playlist } from '../../types/domain';
import type { ListenerSubmissionReview } from '../listener-submissions/services/submissionStore';

function playlist(overrides: Partial<Playlist> = {}): Playlist {
  return {
    schemaVersion: 1,
    playlistId: 'playlist-1',
    ownerAddress: 'owner',
    title: 'Playlist',
    visibility: 'private',
    latestVersionId: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function review(status: ListenerSubmissionReview['status']): ListenerSubmissionReview {
  return {
    metadata: {
      service: 'JSON',
      publisherName: 'Listener',
      identifier: `nodefm-track-submission-${status}`,
      created: 1,
      updated: null,
    },
    submission: {
      schemaVersion: 1,
      submissionId: status,
      submitterName: 'Listener',
      submitterAddress: 'Q-listener',
      title: 'Submission',
      audio: { service: 'AUDIO', name: 'Listener', identifier: 'audio' },
      durationMs: 1000,
      submittedAt: '2026-01-01T00:00:00.000Z',
    },
    status,
    moderation: null,
  };
}

describe('dashboard count resolution', () => {
  it('returns a real loaded count', () => {
    expect(
      resolveDashboardCount(
        { loaded: true, loading: false, error: null, incomplete: false, count: 4 },
        'Tracks',
      ),
    ).toEqual({ status: 'ready', value: 4, hint: 'Tracks' });
  });

  it('preserves a real partial count instead of showing a placeholder dash', () => {
    expect(
      resolveDashboardCount(
        { loaded: true, loading: false, error: null, incomplete: true, count: 2 },
        'Tracks',
      ),
    ).toEqual({ status: 'incomplete', value: 2, hint: 'Partial count' });
  });

  it('reports loading and error states without inventing counts', () => {
    expect(
      resolveDashboardCount(
        { loaded: false, loading: true, error: null, incomplete: false, count: 0 },
        'Tracks',
      ),
    ).toEqual({ status: 'loading', value: null, hint: 'Loading…' });

    expect(
      resolveDashboardCount(
        { loaded: false, loading: false, error: 'boom', incomplete: false, count: 0 },
        'Tracks',
      ),
    ).toEqual({ status: 'error', value: null, hint: 'Unable to load' });
  });
});

describe('dashboard summary selectors', () => {
  it('counts logical playlists with a published version, not immutable versions', () => {
    expect(
      getPublishedPlaylistCount([
        playlist({ playlistId: 'a', latestVersionId: 'version-a' }),
        playlist({ playlistId: 'b', latestVersionId: '' }),
        playlist({ playlistId: 'c', latestVersionId: 'version-c' }),
      ]),
    ).toBe(2);
  });

  it('counts only PENDING listener submissions', () => {
    expect(
      getPendingSubmissionCount([
        review('PENDING'),
        review('ACCEPTED'),
        review('PENDING'),
        review('REJECTED'),
        review('UNRESOLVED'),
      ]),
    ).toBe(2);
  });
});

it('lists current and future Request Shows without a lineup, the first one first', () => {
  const now = Date.parse('2026-01-02T00:00:00.000Z');
  const event = (eventId: string, day: number, type: 'dynamic-program' | 'playlist') =>
    ({
      eventId,
      startUtc: `2026-01-0${day}T10:00:00.000Z`,
      endUtc: `2026-01-0${day}T11:00:00.000Z`,
      source: { type },
    }) as never;
  const missing = getRequestShowsWithoutLineup(
    [
      event('later', 5, 'dynamic-program'),
      event('next', 3, 'dynamic-program'),
      event('ready', 4, 'dynamic-program'),
      event('past', 1, 'dynamic-program'),
      event('playlist', 3, 'playlist'),
    ],
    [{ scheduleEventId: 'ready' } as never],
    now,
  );
  expect(missing.map(({ eventId }) => eventId)).toEqual(['next', 'later']);
});
