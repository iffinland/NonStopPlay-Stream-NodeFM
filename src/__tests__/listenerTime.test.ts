import { describe, expect, it } from 'vitest';
import { formatListenerSchedule, formatOtherClocks } from '../utils/listenerTime';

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
