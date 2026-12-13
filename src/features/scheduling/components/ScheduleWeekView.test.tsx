// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ScheduleEvent } from '../../../types/domain';
import { ScheduleWeekView } from './ScheduleWeekView';

// Tallinn is UTC+2 in January; 2026-01-07 is a Wednesday.
const event = (eventId: string, startUtc: string, endUtc: string) =>
  ({ eventId, title: eventId, startUtc, endUtc }) as ScheduleEvent;
const handlers = {
  onSlotClick: vi.fn(),
  onEventClick: vi.fn(),
  onEventMove: vi.fn(),
  onEventResize: vi.fn(),
};
const view = (events: ScheduleEvent[]) =>
  render(
    <ScheduleWeekView
      {...handlers}
      events={events}
      timeZone="Europe/Tallinn"
      selectedDate="2026-01-07"
      nowUtcMs={Date.parse('2026-01-07T10:00:00.000Z')}
    />,
  );
const block = (title: RegExp) => screen.getByTitle(title) as HTMLElement;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('places programs by station time', () => {
  view([event('Noon', '2026-01-07T10:00:00.000Z', '2026-01-07T11:30:00.000Z')]);
  const noon = block(/^Noon 12:00–13:30$/);
  expect(noon.style.top).toBe('50%');
  expect(noon.style.height).toBe('6.25%');
});

it('draws a program that ends at midnight at its full length', () => {
  view([event('Late', '2026-01-07T20:00:00.000Z', '2026-01-07T22:00:00.000Z')]);
  expect(parseFloat(block(/^Late 22:00–00:00$/).style.height)).toBeCloseTo(8.333, 2);
});

it('splits a program over midnight between two days', () => {
  view([event('Night', '2026-01-07T21:00:00.000Z', '2026-01-08T00:00:00.000Z')]);
  expect(parseFloat(block(/^Night 23:00–00:00$/).style.height)).toBeCloseTo(4.167, 2);
  expect(parseFloat(block(/^Night 00:00–02:00$/).style.height)).toBeCloseTo(8.333, 2);
});

it('reports empty slots and programs that were pressed', () => {
  const noon = event('Noon', '2026-01-07T10:00:00.000Z', '2026-01-07T11:00:00.000Z');
  view([noon]);
  fireEvent.click(screen.getByLabelText('Create event on 2026-01-05 at 09:00'));
  expect(handlers.onSlotClick).toHaveBeenCalledExactlyOnceWith('2026-01-05', 9);
  fireEvent.keyDown(block(/^Noon/), { key: 'Enter' });
  expect(handlers.onEventClick).toHaveBeenCalledExactlyOnceWith(noon);
});

it('moves a program to the dropped time in quarter hours', () => {
  const noon = event('Noon', '2026-01-07T10:00:00.000Z', '2026-01-07T11:00:00.000Z');
  view([noon]);
  const column = screen.getByLabelText('Create event on 2026-01-08 at 00:00').parentElement!;
  vi.spyOn(column, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 1440 } as DOMRect);
  const dragStart = new Event('dragstart', { bubbles: true });
  Object.assign(dragStart, { dataTransfer: {} });
  fireEvent(block(/^Noon/), dragStart);
  const drop = new MouseEvent('drop', { bubbles: true, clientY: 9 * 60 + 5 });
  fireEvent(column, drop);
  expect(handlers.onEventMove).toHaveBeenCalledExactlyOnceWith(
    noon,
    Date.parse('2026-01-08T07:00:00.000Z'),
  );
});
