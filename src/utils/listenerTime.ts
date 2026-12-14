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
