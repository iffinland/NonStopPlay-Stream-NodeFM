/* ============================================================
 * NodeFM Station — Program calendar for listeners
 *
 * Which local days a day, week or month view shows, and which
 * programs fall on each day, in the listener's own time zone.
 * ============================================================ */

import {
  addDaysToLocalDate,
  formatZonedDateInput,
  parseLocalDateInput,
  resolveZonedWallTimeToUtc,
} from '../scheduling/services/timezone';

export type ScheduleView = 'day' | 'week' | 'month';

type ProgramTimes = { eventId: string; startUtc: string; endUtc: string };

export type ScheduleDay<T> = { date: string; events: T[] };

/** The local date (YYYY-MM-DD) of a moment in a time zone. */
export function localDateOf(utcMs: number, timeZone: string): string {
  return formatZonedDateInput(Math.floor(utcMs), timeZone);
}

/** Weekday of a local date: 0 = Monday … 6 = Sunday. */
function weekdayIndex(date: string): number {
  const { year, month, day } = parseLocalDateInput(date);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

/** The local dates a view shows around `anchor`. Weeks start on Monday. */
export function scheduleViewDays(view: ScheduleView, anchor: string): string[] {
  if (view === 'day') return [anchor];
  if (view === 'week') {
    const monday = addDaysToLocalDate(anchor, -weekdayIndex(anchor));
    return Array.from({ length: 7 }, (_, index) => addDaysToLocalDate(monday, index));
  }
  const { year, month } = parseLocalDateInput(anchor);
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length }, (_, index) => addDaysToLocalDate(first, index));
}

/** The anchor one view earlier (−1) or later (+1). */
export function shiftScheduleAnchor(view: ScheduleView, anchor: string, delta: -1 | 1): string {
  if (view === 'day') return addDaysToLocalDate(anchor, delta);
  if (view === 'week') return addDaysToLocalDate(anchor, 7 * delta);
  const { year, month } = parseLocalDateInput(anchor);
  const target = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/** The UTC moment a local day starts (a skipped midnight moves to the first valid minute). */
export function localDayStartUtc(date: string, timeZone: string): number {
  const { year, month, day } = parseLocalDateInput(date);
  for (let minute = 0; minute < 180; minute += 30) {
    const result = resolveZonedWallTimeToUtc(
      { year, month, day, hour: Math.floor(minute / 60), minute: minute % 60 },
      timeZone,
    );
    if (result.status === 'ok') return result.utcMs;
    if (result.status === 'ambiguous') return Math.min(...result.candidatesMs);
  }
  return Date.UTC(year, month - 1, day);
}

/**
 * The programs on each day, earliest first. A program that runs over
 * midnight is listed on both days.
 */
export function programsByDay<T extends ProgramTimes>(
  events: readonly T[],
  days: readonly string[],
  timeZone: string,
): ScheduleDay<T>[] {
  const sorted = [...events].sort((a, b) => Date.parse(a.startUtc) - Date.parse(b.startUtc));
  return days.map((date) => {
    const start = localDayStartUtc(date, timeZone);
    const end = localDayStartUtc(addDaysToLocalDate(date, 1), timeZone);
    return {
      date,
      events: sorted.filter(
        (event) => Date.parse(event.startUtc) < end && Date.parse(event.endUtc) > start,
      ),
    };
  });
}

/** "Fri 18 Dec" style label for a local date. */
export function formatScheduleDayLabel(date: string, locale?: string): string {
  const { year, month, day } = parseLocalDateInput(date);
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** "December 2026" or "14 – 20 Dec 2026" style title of a view. */
export function formatScheduleRangeTitle(
  view: ScheduleView,
  days: readonly string[],
  locale?: string,
): string {
  const toDate = (date: string) => {
    const { year, month, day } = parseLocalDateInput(date);
    return new Date(Date.UTC(year, month - 1, day));
  };
  const first = toDate(days[0]);
  if (view === 'month')
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(first);
  const full = new Intl.DateTimeFormat(locale, {
    weekday: view === 'day' ? 'long' : undefined,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  if (view === 'day') return full.format(first);
  return `${new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(first)} – ${full.format(toDate(days[days.length - 1]))}`;
}
