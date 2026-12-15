// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PlaylistVersion, Track } from '../../../types/domain';
import { AddTracksPanel } from './AddTracksPanel';
import { PlaylistVersionList } from './PlaylistVersionList';

const tracks = Array.from(
  { length: 60 },
  (_, index) =>
    ({
      schemaVersion: 1,
      trackId: `t${index}`,
      title: `Song ${String(index).padStart(2, '0')}`,
      ownerAddress: 'Q-owner',
      durationMs: 60_000,
      audio: { service: 'AUDIO', name: 'Station', identifier: `a${index}` },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }) as Track,
);

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows one page of the library and marks the tracks already in the playlist', () => {
  const onAdd = vi.fn();
  render(
    <AddTracksPanel
      libraryTracks={tracks}
      draftTracks={[tracks[0]]}
      onAdd={onAdd}
      onAddMany={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByLabelText('Hide tracks already in this playlist'));
  fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'title' } });
  const buttons = screen.getAllByRole('button', { name: /^(Add|Added)$/ });
  expect(buttons.length).toBeLessThan(tracks.length);
  expect(screen.getAllByRole('button', { name: 'Added' })).toHaveLength(1);
  fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]);
  expect(onAdd).toHaveBeenCalledTimes(1);
});

const titles = () =>
  [...document.querySelectorAll('.playlist-editor__library-item-title')].map(
    (node) => node.textContent ?? '',
  );

it('hides the tracks already in the playlist and adds all others after a confirmation', () => {
  const onAddMany = vi.fn();
  render(
    <AddTracksPanel
      libraryTracks={tracks.slice(0, 5)}
      draftTracks={[tracks[0], tracks[1]]}
      onAdd={vi.fn()}
      onAddMany={onAddMany}
    />,
  );
  expect(screen.queryByRole('button', { name: 'Added' })).toBeNull();
  expect(screen.getByText('3 tracks not in this playlist')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Add all 3' }));
  expect(onAddMany).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Add 3 tracks' }));
  expect(onAddMany).toHaveBeenCalledTimes(1);
  expect(onAddMany.mock.calls[0][0].map((track: Track) => track.trackId).sort()).toEqual([
    't2',
    't3',
    't4',
  ]);
});

it('shows the newest tracks first and only those added since the last version', () => {
  const at = (index: number, createdAt: string) => ({ ...tracks[index], createdAt });
  const library = [
    at(0, '2026-01-01T00:00:00.000Z'),
    at(1, '2026-03-01T00:00:00.000Z'),
    at(2, '2026-02-01T00:00:00.000Z'),
    at(3, '2026-03-01T00:00:00.000Z'),
  ];
  render(
    <AddTracksPanel
      libraryTracks={library}
      draftTracks={[]}
      onAdd={vi.fn()}
      onAddMany={vi.fn()}
      latestVersion={{ versionNumber: 4, createdAt: '2026-01-15T00:00:00.000Z' }}
    />,
  );
  // Same time (one bulk import): the one stored later comes first.
  expect(titles()).toEqual(['Song 03', 'Song 01', 'Song 02', 'Song 00']);
  fireEvent.change(screen.getByLabelText('Added to station'), {
    target: { value: 'since-version' },
  });
  expect(titles()).toEqual(['Song 03', 'Song 01', 'Song 02']);
  expect(screen.getByRole('button', { name: 'Add all 3' })).toBeTruthy();
});

const version = (versionNumber: number) =>
  ({
    schemaVersion: 1,
    versionId: `v${versionNumber}`,
    versionNumber,
    playlistId: 'p',
    tracks: [],
    totalDurationMs: 0,
    createdBy: 'Q-owner',
    createdAt: '2026-01-01T00:00:00.000Z',
  }) as PlaylistVersion;

it('offers deleting only for versions that nothing uses', () => {
  const props = {
    versions: [1, 2, 3, 4].map(version),
    latestVersionId: 'v4',
    defaultRotationVersionId: 'v3',
    references: new Map([['v2', [{ kind: 'schedule-event', id: 'e', label: 'Evening' } as never]]]),
    busy: null,
    result: null,
    onRestore: vi.fn(),
    onDelete: vi.fn(),
  };
  const view = render(<PlaylistVersionList {...props} scheduleLoaded />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(props.onDelete).toHaveBeenCalledExactlyOnceWith('v1');
  expect(screen.getByText('Referenced by Evening')).toBeTruthy();
  view.rerender(<PlaylistVersionList {...props} scheduleLoaded={false} />);
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
});

it('offers every version except the one already on air for the default rotation', () => {
  const onPutOnAir = vi.fn();
  const props = {
    versions: [1, 2].map(version),
    latestVersionId: 'v2',
    defaultRotationVersionId: 'v1',
    references: new Map(),
    scheduleLoaded: true,
    busy: null,
    result: null,
    onRestore: vi.fn(),
    onDelete: vi.fn(),
  };
  const view = render(<PlaylistVersionList {...props} onPutOnAir={onPutOnAir} />);
  fireEvent.click(screen.getByRole('button', { name: 'Put on Air' }));
  expect(onPutOnAir).toHaveBeenCalledExactlyOnceWith('v2');
  view.rerender(<PlaylistVersionList {...props} />);
  expect(screen.queryByRole('button', { name: 'Put on Air' })).toBeNull();
});
