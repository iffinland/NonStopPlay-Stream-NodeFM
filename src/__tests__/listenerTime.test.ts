import { describe, expect, it } from 'vitest';
import {
  formatListenerSchedule,
  formatOtherClocks,
  formatTimeUntil,
  pickUpcomingPrograms,
} from '../utils/listenerTime';

const START = '2026-12-14T20:30:00.000Z';
const END = '2026-12-14T21:30:00.000Z';

describe('listener-local program times', () => {
  it('shows the listener clock first, and the station clock when it differs', () => {
    expect(formatListenerSchedule(START, END, 'America/New_York', 'Europe/Tallinn')).toEqual({
      date: '2026-12-14',
      timeRange: '15:30–16:30',
      duration: '60 min',
      station: 'Station time 22:30–23:30',
    });
  });

  it('names the station date when it is another day there', () => {
    expect(formatListenerSchedule(START, END, 'Asia/Tokyo', 'Europe/Tallinn')).toMatchObject({
      date: '2026-12-15',
      timeRange: '05:30–06:30',
      station: 'Station time 2026-12-14 · 22:30–23:30',
    });
  });

  it('shows one time when both clocks agree, also in another zone', () => {
    expect(
      formatListenerSchedule(START, END, 'Europe/Helsinki', 'Europe/Tallinn').station,
    ).toBeNull();
  });

  it('keeps the station and UTC clocks in the tooltip', () => {
    expect(formatOtherClocks(Date.parse(START), 'Europe/Tallinn')).toBe(
      'Station 22:30 · 20:30 UTC',
    );
  });
});

describe('countdown to the next program', () => {
  const NOW = Date.parse('2026-12-15T10:00:00.000Z');

  it('shows hours and minutes left, rounded up to the minute', () => {
    expect(formatTimeUntil(NOW + 84 * 60_000, NOW)).toBe('1 H 24 min');
    expect(formatTimeUntil(NOW + 5 * 60_000 + 1_000, NOW)).toBe('6 min');
    expect(formatTimeUntil(NOW + 26 * 3_600_000, NOW)).toBe('26 H 0 min');
  });

  it('never counts below zero', () => {
    expect(formatTimeUntil(NOW, NOW)).toBe('0 min');
    expect(formatTimeUntil(NOW - 60_000, NOW)).toBe('0 min');
  });

  it('lists programs not yet ended, earliest first, and picks the first not started', () => {
    const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
    const events = [
      { eventId: 'later', startUtc: at(120), endUtc: at(180) },
      { eventId: 'ended', startUtc: at(-120), endUtc: at(-60) },
      { eventId: 'on-air', startUtc: at(-30), endUtc: at(30) },
      { eventId: 'next', startUtc: at(84), endUtc: at(100) },
    ];
    const picked = pickUpcomingPrograms(events, NOW);
    expect(picked.events.map((event) => event.eventId)).toEqual(['on-air', 'next', 'later']);
    expect(picked.nextEventId).toBe('next');
    expect(pickUpcomingPrograms(events, NOW, 1).nextEventId).toBeNull();
    expect(pickUpcomingPrograms([], NOW)).toEqual({ events: [], nextEventId: null });
  });
});
