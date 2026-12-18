/* ============================================================
 * NodeFM Station — Station Notices (Public)
 *
 * Compact active-notice display for the radio and about pages.
 * A failed/incomplete load is never rendered as "no notices".
 * ============================================================ */

import { useRef } from 'react';
import { useNotices } from '../useNotices';
import { useAutoScroll } from '../../../hooks/useAutoScroll';
import { getActiveNotices } from '../services/noticeService';
import { useMediaQuery } from '../../../hooks/useMediaQuery';

/** Same width as the radio page CSS that puts the notices beside the track. */
export const NOTICES_ASIDE_QUERY = '(min-width: 900px)';

type Props = {
  nowUtcMs: number;
  /**
   * `aside`: the radio page. Beside the track on wide screens, scrollable and
   * no taller than the track details; a closed "Station Notices" bar on
   * phones. Nothing is shown when there is no notice to read.
   */
  variant?: 'panel' | 'aside';
};

export function StationNotices({ nowUtcMs, variant = 'panel' }: Props) {
  if (variant === 'aside') return <StationNoticesAside nowUtcMs={nowUtcMs} />;
  return <StationNoticesPanel nowUtcMs={nowUtcMs} />;
}

function NoticeCards({ nowUtcMs }: { nowUtcMs: number }) {
  const { notices } = useNotices();
  return (
    <div className="station-notices__list">
      {getActiveNotices(notices, nowUtcMs).map((notice) => (
        <article className="station-notice-card" key={notice.noticeId}>
          {notice.title && <h4 className="station-notice-card__title">{notice.title}</h4>}
          <p className="station-notice-card__message">{notice.message}</p>
        </article>
      ))}
    </div>
  );
}

function StationNoticesAside({ nowUtcMs }: { nowUtcMs: number }) {
  const { notices, loading, error, incomplete, refresh } = useNotices();
  const wide = useMediaQuery(NOTICES_ASIDE_QUERY);
  const count = getActiveNotices(notices, nowUtcMs).length;
  // Long notices scroll slowly; the reader stops it by pointing or touching.
  const scrollRef = useRef<HTMLDivElement>(null);
  useAutoScroll(scrollRef, !loading && count > 0);

  if (loading || (!error && !incomplete && count === 0)) return null;

  const body = (
    <div className="station-notices__scroll" tabIndex={0} ref={scrollRef}>
      {error ? (
        <p className="station-notices__error">
          Notice data unavailable: {error}{' '}
          <button className="button button--secondary" type="button" onClick={refresh}>
            Retry
          </button>
        </p>
      ) : (
        <>
          {incomplete && (
            <p className="station-notices__error">Some station notices could not be loaded.</p>
          )}
          <NoticeCards nowUtcMs={nowUtcMs} />
        </>
      )}
    </div>
  );

  if (wide) {
    return (
      <aside className="station-notices station-notices--aside" aria-label="Station Notices">
        <h3>Station Notices</h3>
        {body}
      </aside>
    );
  }

  return (
    <details className="station-notices station-notices--collapsible">
      <summary>
        <h3>Station Notices</h3>
        {count > 0 && <span className="station-notices__count">{count}</span>}
      </summary>
      {body}
    </details>
  );
}

function StationNoticesPanel({ nowUtcMs }: { nowUtcMs: number }) {
  const { notices, loading, error, incomplete, refresh } = useNotices();

  if (loading) {
    return (
      <section className="station-notices">
        <h3>Station Notices</h3>
        <p className="station-notices__muted">Loading notices…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="station-notices">
        <h3>Station Notices</h3>
        <p className="station-notices__error">
          Notice data unavailable: {error}{' '}
          <button className="button button--secondary" type="button" onClick={refresh}>
            Retry
          </button>
        </p>
      </section>
    );
  }

  const activeNotices = getActiveNotices(notices, nowUtcMs);

  return (
    <section className="station-notices">
      <h3>Station Notices</h3>
      {incomplete && (
        <p className="station-notices__error">Some station notices could not be loaded.</p>
      )}
      {activeNotices.length === 0 ? (
        <p className="station-notices__muted">No active station notices.</p>
      ) : (
        <div className="station-notices__list">
          {activeNotices.map((notice) => (
            <article className="station-notice-card" key={notice.noticeId}>
              {notice.title && <h4 className="station-notice-card__title">{notice.title}</h4>}
              <p className="station-notice-card__message">{notice.message}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
