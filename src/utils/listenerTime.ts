/* ============================================================
 * NodeFM Station — Listener-Local Time
 *
 * Shows program times on the listener's own clock. Presentation only: the
 * schedule itself is edited in station time and stored in UTC.
 * ============================================================ */

import { formatScheduleTimeDisplay, formatStationTimeInput, isValidTimeZone } from './stationTime';
import { formatUtcTime } from './utcTime';

/** The device timezone, or the station's when the browser does not tell it. */
export function getListenerTimeZone(stationTimeZone: string): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isValidTimeZone(zone) ? zone : stationTimeZone;
}

export function formatListenerTimeContext(listenerTimeZone: string): string {
  return `Your time · ${listenerTimeZone || 'UTC'}`;
}

/** The same moment at the station and in UTC, for a tooltip. */
export function formatOtherClocks(utcMs: number, stationTimeZone: string): string {
  return `Station ${formatStationTimeInput(utcMs, stationTimeZone)} · ${formatUtcTime(utcMs)}`;
}

/** `station` is null when the station clock shows the same date and time. */
export function formatListenerSchedule(
  startUtc: string,
  endUtc: string,
  listenerTimeZone: string,
  stationTimeZone: string,
): { date: string; timeRange: string; duration: string; station: string | null } {
  const own = formatScheduleTimeDisplay(startUtc, endUtc, listenerTimeZone);
  const station = formatScheduleTimeDisplay(startUtc, endUtc, stationTimeZone);
  const isSameDate = own.stationDate === station.stationDate;
  const isSame = isSameDate && own.stationTimeRange === station.stationTimeRange;

  return {
    date: own.stationDate,
    timeRange: own.stationTimeRange,
    duration: own.durationMinutes,
    station: isSame
      ? null
      : `Station time ${isSameDate ? '' : `${station.stationDate} · `}${station.stationTimeRange}`,
  };
}

/** Time left until a start in hours and minutes, rounded up: "1:24", "0:05". */
/** Time left until a start, as "1 H 24 min", or "6 min" under an hour. */
export function formatTimeUntil(startUtcMs: number, nowUtcMs: number): string {
  const minutes = Math.max(0, Math.ceil((startUtcMs - nowUtcMs) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} H ${minutes % 60} min` : `${minutes} min`;
}

type ProgramTimes = { eventId: string; startUtc: string; endUtc: string };

/**
 * Programs that have not ended, earliest first, and the first one that has
 * not started yet: the one the listener counts down to.
 */
export function pickUpcomingPrograms<T extends ProgramTimes>(
  events: readonly T[],
  nowUtcMs: number,
  limit = 6,
): { events: T[]; nextEventId: string | null } {
  const upcoming = events
    .filter((event) => Date.parse(event.endUtc) > nowUtcMs)
    .sort((left, right) => Date.parse(left.startUtc) - Date.parse(right.startUtc))
    .slice(0, limit);
  const next = upcoming.find((event) => Date.parse(event.startUtc) > nowUtcMs);
  return { events: upcoming, nextEventId: next?.eventId ?? null };
}
