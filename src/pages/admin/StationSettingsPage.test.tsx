// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const state = vi.hoisted(() => ({
  station: null as null | Record<string, unknown>,
  versionsMissing: false,
  save: vi.fn<(input: Record<string, unknown>) => Promise<void>>(),
}));
const versions: Record<string, object[]> = {
  music: [{ versionId: 'm1', versionNumber: 1, tracks: [{ trackId: 'a', durationMs: 9 }] }],
  jingles: [
    { versionId: 'j1', versionNumber: 1, tracks: [{ trackId: 'old', durationMs: 5 }] },
    {
      versionId: 'j2',
      versionNumber: 2,
      tracks: [{ trackId: 'new', durationMs: 7, kind: 'STATION_TRACK' }],
    },
  ],
};
vi.mock('../../features/station', () => ({
  useStation: () => ({
    station: state.station,
    loaded: true,
    loading: false,
    error: null,
    saveStation: state.save,
    refresh: vi.fn(),
  }),
}));
vi.mock('../../hooks/usePlaylists', () => {
  const playlists = [
    { playlistId: 'music', title: 'Music', latestVersionId: 'm1' },
    { playlistId: 'jingles', title: 'Jingles', latestVersionId: 'j2' },
  ];
  return {
    usePlaylists: () => ({
      playlists,
      loaded: true,
      loading: false,
      error: null,
      getVersions: (id: string) =>
        state.versionsMissing && id === 'jingles' ? [] : (versions[id] ?? []),
      refresh: vi.fn(),
    }),
  };
});
vi.mock('../../features/notices/components', () => ({ NoticeAdminPanel: () => null }));

import StationSettingsPage from './StationSettingsPage';

const base = {
  name: 'Radio',
  timezone: 'UTC',
  defaultRotationPlaylistId: 'music',
  defaultRotationPlaylistVersionId: 'm1',
  stationEpochUtc: '2026-01-01T00:00:00.000Z',
  messagingEnabled: false,
  tipsEnabled: false,
};
const save = () =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save Station' })));
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const savedJingles = () => state.save.mock.calls[0][0].jingles;

beforeEach(() => {
  state.station = base;
  state.versionsMissing = false;
  state.save.mockClear();
});
afterEach(cleanup);

describe('jingle settings', () => {
  it('saves the latest version of the chosen playlist', async () => {
    render(<StationSettingsPage />);
    choose('Jingle playlist', 'jingles');
    choose('Songs between jingles', '3');
    await save();
    expect(savedJingles()).toEqual({
      playlistId: 'jingles',
      everyTracks: 3,
      tracks: [{ trackId: 'new', durationMs: 7 }],
    });
  });

  it('refuses the rotation playlist and an invalid number', async () => {
    render(<StationSettingsPage />);
    choose('Jingle playlist', 'music');
    await save();
    expect(screen.getByText(/separate playlist/)).toBeTruthy();
    choose('Jingle playlist', 'jingles');
    choose('Songs between jingles', '0');
    await save();
    expect(screen.getByText(/must be 1 to 50/)).toBeTruthy();
    expect(state.save).not.toHaveBeenCalled();
  });

  it('keeps the jingles in use when their playlist cannot be read, and can remove them', async () => {
    const jingles = {
      playlistId: 'jingles',
      everyTracks: 5,
      tracks: [{ trackId: 'kept', durationMs: 4 }],
    };
    state.station = { ...base, jingles };
    state.versionsMissing = true;
    render(<StationSettingsPage />);
    await save();
    expect(savedJingles()).toEqual(jingles);
    state.save.mockClear();
    choose('Jingle playlist', '');
    await save();
    expect(state.save.mock.calls[0][0]).toHaveProperty('jingles', undefined);
  });
});
