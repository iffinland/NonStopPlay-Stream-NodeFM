// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PlaylistVersion } from '../../../types/domain';

const state = vi.hoisted(() => ({
  playlists: { loaded: true, error: null as string | null, incomplete: false },
  schedule: { loaded: true, error: null, incomplete: false, events: [] as unknown[] },
  show: { loaded: true, error: null, occurrences: [] as unknown[] },
  defaultVersion: 'other',
}));
const versions: Record<string, Pick<PlaylistVersion, 'versionId' | 'tracks'>[]> = {
  evening: [
    { versionId: 'evening-1', tracks: [{ trackId: 'song', durationMs: 1 }] },
    { versionId: 'evening-2', tracks: [{ trackId: 'another', durationMs: 1 }] },
  ],
  morning: [{ versionId: 'morning-1', tracks: [{ trackId: 'song', durationMs: 1 }] }],
};
vi.mock('../../station', () => ({
  useStation: () => ({ station: { defaultRotationPlaylistVersionId: state.defaultVersion } }),
}));
vi.mock('../../../hooks/usePlaylists', () => ({
  usePlaylists: () => ({
    ...state.playlists,
    playlists: [
      { playlistId: 'evening', title: 'Evening', latestVersionId: 'evening-2' },
      { playlistId: 'morning', title: 'Morning', latestVersionId: 'morning-1' },
    ],
    getVersions: (id: string) => versions[id],
  }),
}));
vi.mock('../../scheduling/hooks/useScheduler', () => ({ useScheduler: () => state.schedule }));
vi.mock('../../dynamic-programs/request-show/useRequestShow', () => ({
  useRequestShow: () => state.show,
}));
import { RemoveTrackDialog } from './RemoveTrackDialog';

const event = (title: string, year: number, source: object) => ({
  eventId: `${title}-${year}`,
  title,
  endUtc: `${year}-01-01T00:00:00.000Z`,
  source,
});
function dialog(trackId: string) {
  const onConfirm = vi.fn();
  render(
    <RemoveTrackDialog
      track={{ trackId, title: 'Song' }}
      onConfirm={onConfirm}
      onClose={vi.fn()}
    />,
  );
  return onConfirm;
}
beforeEach(() => {
  state.playlists = { loaded: true, error: null, incomplete: false };
  state.schedule.events = [];
  state.show.occurrences = [];
  state.defaultVersion = 'other';
});
afterEach(cleanup);

it('lists every use on air and asks before removing', () => {
  const old = { type: 'playlist', playlistVersionId: 'evening-1' };
  state.defaultVersion = 'morning-1';
  state.schedule.events = [
    event('Night show', 2999, old),
    event('Night show', 2998, old),
    event('Ended show', 2020, old),
    event('Requests', 2999, { type: 'dynamic-program' }),
  ];
  state.show.occurrences = [
    { scheduleEventId: 'Requests-2999', tracks: [{ trackId: 'song', durationMs: 1 }] },
  ];
  const onConfirm = dialog('song');
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Default rotation, on air whenever no program is scheduled',
    'Scheduled program: Night show',
    'Scheduled program: Requests',
    'Playlist: Morning',
  ]);
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Anyway' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});
it('says when nothing uses the track', () => {
  dialog('unused');
  expect(screen.getByText('No playlist or upcoming program uses this track.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Remove Track' })).toBeTruthy();
});
it('waits for the check and does not call an unread list complete', () => {
  state.playlists = { loaded: false, error: null, incomplete: false };
  dialog('unused');
  expect((screen.getByRole('button', { name: 'Remove Track' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  cleanup();
  state.playlists = { loaded: false, error: 'Node unavailable', incomplete: false };
  dialog('unused');
  expect(screen.getByText(/Some station data could not be read/)).toBeTruthy();
  expect(screen.queryByText(/No playlist or upcoming program/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Remove Anyway' })).toBeTruthy();
});
