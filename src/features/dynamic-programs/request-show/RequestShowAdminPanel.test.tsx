// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ScheduleEvent } from '../../../types/domain';
import { RequestShowAdminPanel } from './RequestShowAdminPanel';
import { materializeRequestShowOccurrenceBatchForDefinitions } from './requestShowStore';

const state = vi.hoisted(() => ({
  likes: { aggregates: {}, ready: true, loading: false, incomplete: false },
  show: {
    definitions: [{ programDefinitionId: 'd', title: 'Requests', targetDurationMs: 1_800_000 }],
    occurrences: [] as unknown[],
    loaded: true,
    loading: false,
    error: null,
    createDefinition: vi.fn(),
    updateDefinition: vi.fn(),
    refresh: vi.fn(),
  },
}));
vi.mock('../../station', () => ({
  useStation: () => ({ station: null }),
  useStationIdentity: () => ({ publisherName: 'Station' }),
}));
vi.mock('../../../hooks/useLibrary', () => ({
  useLibrary: () => ({ tracks: [{ trackId: 't', durationMs: 60_000 }], loading: false }),
}));
vi.mock('../../likes/useLikes', () => ({ useLikes: () => state.likes }));
vi.mock('./useRequestShow', () => ({ useRequestShow: () => state.show }));
vi.mock('./requestShowStore', () => ({
  materializeRequestShowOccurrenceBatchForDefinitions: vi.fn(),
}));
const materialize = vi.mocked(materializeRequestShowOccurrenceBatchForDefinitions);

const event = (eventId: string, programDefinitionId: string) =>
  ({
    eventId,
    startUtc: '2026-01-07T10:00:00.000Z',
    endUtc: '2026-01-07T11:00:00.000Z',
    source: { type: 'dynamic-program', programDefinitionId },
  }) as ScheduleEvent;

beforeEach(() => {
  vi.clearAllMocks();
  state.likes.incomplete = false;
  state.show.occurrences = [];
});
afterEach(cleanup);

it('saves a valid definition and refuses an invalid one before publishing', async () => {
  render(<RequestShowAdminPanel events={[]} />);
  const duration = screen.getByLabelText('Target duration (minutes)');
  fireEvent.change(duration, { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Definition' }));
  expect(screen.getByText('Duration must be a positive number of minutes.')).toBeTruthy();
  expect(state.show.createDefinition).not.toHaveBeenCalled();
  fireEvent.change(duration, { target: { value: '45' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Definition' }));
  await screen.findByText('Request Show definition saved.');
  expect(state.show.createDefinition).toHaveBeenCalledExactlyOnceWith({
    title: 'Request Show',
    targetDurationMs: 2_700_000,
    maxTrackDurationMs: 600_000,
  });
});

it('saves the longest track chosen for the show', async () => {
  render(<RequestShowAdminPanel events={[]} />);
  fireEvent.change(screen.getByLabelText(/Longest track/), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Definition' }));
  expect(
    await screen.findByText('Longest track must be a positive number of minutes.'),
  ).toBeTruthy();
  expect(state.show.createDefinition).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText(/Longest track/), { target: { value: '240' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Definition' }));
  await screen.findByText('Request Show definition saved.');
  expect(state.show.createDefinition).toHaveBeenCalledWith(
    expect.objectContaining({ maxTrackDurationMs: 240 * 60_000 }),
  );
});

it('publishes only missing lineups and names an event without its definition', async () => {
  state.show.occurrences = [{ scheduleEventId: 'done', tracks: [1, 2] }];
  materialize.mockResolvedValue({
    status: 'all-published',
    publishedOccurrences: [{}],
    failedScheduleEventIds: [],
  } as never);
  render(
    <RequestShowAdminPanel events={[event('done', 'd'), event('new', 'd'), event('lost', 'x')]} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Materialize 2 missing' }));
  await waitFor(() => expect(materialize).toHaveBeenCalledTimes(1));
  expect(materialize.mock.calls[0][0].map((entry) => entry.scheduleEvent.eventId)).toEqual(['new']);
  expect(
    (await screen.findAllByText(/lost: missing Request Show definition/)).length,
  ).toBeGreaterThan(0);
});

it('does not rank songs from an incomplete list of Likes', () => {
  state.likes.incomplete = true;
  render(<RequestShowAdminPanel events={[event('new', 'd')]} />);
  const button = screen.getByRole('button', { name: 'Materialize 1 missing' });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText(/Like discovery is incomplete/)).toBeTruthy();
});
