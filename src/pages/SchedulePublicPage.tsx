/* ============================================================
 * NodeFM Station — Program schedule (Public)
 *
 * The whole published schedule by day, week or month, in the
 * listener's own time. Uses the same schedule events as the
 * radio page.
 * ============================================================ */

import { useMemo, useState } from 'react';
import { PageShell } from '../components/PageShell';
import { LoadingState } from '../components/LoadingState';
import { useLiveRadioTimelineState } from '../features/radio/player';
import {
  formatScheduleDayLabel,
  formatScheduleRangeTitle,
  localDateOf,
  programsByDay,
  scheduleViewDays,
  shiftScheduleAnchor,
  type ScheduleView,
} from '../features/schedule-view/scheduleCalendar';
import { formatZonedTimeInput } from '../features/scheduling/services/timezone';
import { formatListenerTimeContext, getListenerTimeZone } from '../utils/listenerTime';

const VIEWS: Array<{ view: ScheduleView; label: string }> = [
  { view: 'day', label: 'Day' },
  { view: 'week', label: 'Week' },
  { view: 'month', label: 'Month' },
];

function durationLabel(startMs: number, endMs: number): string {
  const minutes = Math.round((endMs - startMs) / 60_000);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes % 60 === 0 ? `${hours} H` : `${hours} H ${minutes % 60} min`;
}

export default function SchedulePublicPage() {
  const { timeline } = useLiveRadioTimelineState();
  const stationTimeZone = timeline.displayStation?.timezone ?? '';
  const timeZone = getListenerTimeZone(stationTimeZone) || 'UTC';
  const nowUtcMs = timeline.nowUtcMs;
  const today = localDateOf(nowUtcMs, timeZone);

  const [view, setView] = useState<ScheduleView>('week');
  const [anchor, setAnchor] = useState<string | null>(null);
  const currentAnchor = anchor ?? today;

  const days = useMemo(() => scheduleViewDays(view, currentAnchor), [view, currentAnchor]);
  const byDay = useMemo(
    () => programsByDay(timeline.scheduleEvents, days, timeZone),
    [timeline.scheduleEvents, days, timeZone],
  );
  // The month view lists only days with programs.
  const shownDays = view === 'month' ? byDay.filter((day) => day.events.length > 0) : byDay;
  const total = new Set(byDay.flatMap((day) => day.events.map((event) => event.eventId))).size;

  if (!timeline.dataLoaded && !timeline.dataError) {
    return (
      <PageShell title="Schedule">
        <LoadingState message="Loading the schedule…" />
      </PageShell>
    );
  }

  return (
    <PageShell title="Schedule">
      <div className="schedule-view">
        <div className="schedule-view__toolbar">
          <div className="schedule-view__tabs" role="tablist" aria-label="Schedule view">
            {VIEWS.map((item) => (
              <button
                key={item.view}
                type="button"
                role="tab"
                aria-selected={view === item.view}
                className={`schedule-view__tab${view === item.view ? ' schedule-view__tab--active' : ''}`}
                onClick={() => setView(item.view)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="schedule-view__nav">
            <button
              className="button button--secondary"
              type="button"
              aria-label={`Previous ${view}`}
              onClick={() => setAnchor(shiftScheduleAnchor(view, currentAnchor, -1))}
            >
              ‹
            </button>
            <button
              className="button button--secondary"
              type="button"
              disabled={days.includes(today)}
              onClick={() => setAnchor(null)}
            >
              Today
            </button>
            <button
              className="button button--secondary"
              type="button"
              aria-label={`Next ${view}`}
              onClick={() => setAnchor(shiftScheduleAnchor(view, currentAnchor, 1))}
            >
              ›
            </button>
          </div>
        </div>

        <div className="schedule-view__heading">
          <h3>{formatScheduleRangeTitle(view, days)}</h3>
          <span className="schedule-view__zone">{formatListenerTimeContext(timeZone)}</span>
        </div>

        {timeline.dataError && (
          <p className="form-error">The schedule could not be fully loaded: {timeline.dataError}</p>
        )}

        {total === 0 ? (
          <p className="radio-page__placeholder">No programs are scheduled in this period.</p>
        ) : (
          <div className={`schedule-view__days schedule-view__days--${view}`}>
            {shownDays.map((day) => (
              <section
                key={day.date}
                className={`schedule-view__day${day.date === today ? ' schedule-view__day--today' : ''}`}
              >
                {view !== 'day' && (
                  <h4 className="schedule-view__day-title">
                    {formatScheduleDayLabel(day.date)}
                    {day.date === today && <span className="schedule-view__today">Today</span>}
                  </h4>
                )}
                {day.events.length === 0 ? (
                  <p className="schedule-view__empty">No programs</p>
                ) : (
                  <ol className="schedule-view__list">
                    {day.events.map((event) => {
                      const start = Date.parse(event.startUtc);
                      const end = Date.parse(event.endUtc);
                      const onAir = start <= nowUtcMs && nowUtcMs < end;
                      const ended = end <= nowUtcMs;
                      return (
                        <li
                          key={event.eventId}
                          className={`schedule-view__event${onAir ? ' schedule-view__event--on-air' : ''}${ended ? ' schedule-view__event--ended' : ''}`}
                        >
                          <span className="schedule-view__time">
                            {formatZonedTimeInput(start, timeZone)}–
                            {formatZonedTimeInput(end, timeZone)}
                          </span>
                          <span className="schedule-view__title">
                            {event.title ?? 'Scheduled program'}
                          </span>
                          <span className="schedule-view__meta">
                            {onAir ? (
                              <span className="radio-page__on-air-badge">ON AIR</span>
                            ) : (
                              durationLabel(start, end)
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
