/* ============================================================
 * NodeFM Station — Radio Page (Public)
 *
 * The primary listener experience: what is on air now, the player,
 * Like and Share, and the tracks and programs coming up.
 * ============================================================ */

import { Link } from 'react-router-dom';
import { CoverImage } from '../components/CoverImage';
import { PageShell } from '../components/PageShell';
import {
  useLiveRadioControls,
  useLiveRadioTimelineState,
  useStartupSettled,
} from '../features/radio/player';
import { usePlayerStateSelector, type PlayerState } from '../audio';
import { StationMusicScopeBadge, useStation } from '../features/station';
import { useAuth } from '../app/providers/authContext';
import { useLikes } from '../features/likes/useLikes';
import { formatDurationMs } from '../utils/duration';
import { formatStationTimeInput } from '../utils/stationTime';
import {
  formatListenerSchedule,
  formatListenerTimeContext,
  formatOtherClocks,
  formatTimeUntil,
  getListenerTimeZone,
  pickUpcomingPrograms,
} from '../utils/listenerTime';
import { LISTED_TRACK_COUNT } from '../features/radio/hooks/useRadioTimeline';
import { useEffect, useMemo, useState } from 'react';
import type { Track } from '../types/domain';
import { MessageOwnerModal } from '../features/messaging';
import { TipOwnerModal } from '../features/tips';
import { ShareModal } from '../features/sharing';
import { StationNotices } from '../features/notices/components';
import { TrackDetailModal } from '../features/tracks';
import { StageEffects } from '../features/effects/StageEffects';
import { recordStartupEvent } from '../services/perf/startupDiagnostics';
import { LiveRadioLoadingIndicator } from '../features/radio/components/LiveRadioLoadingIndicator';

const selectCurrentTrack = (state: PlayerState) => state.currentTrack;

export default function RadioPage() {
  const { timeline, playbackError, playbackWarning } = useLiveRadioTimelineState();
  const { retry } = useLiveRadioControls();
  // Only the loaded track (title/artist/cover); not every progress tick (B-06).
  const playerTrack = usePlayerStateSelector(selectCurrentTrack);
  const { station, loading: stationLoading, refresh: refreshStation } = useStation();
  const { auth, refresh: connect } = useAuth();
  const { displayStation } = timeline;
  const stationTimeZone = displayStation?.timezone ?? '';
  const listenerTimeZone = getListenerTimeZone(stationTimeZone);
  const comingUp = timeline.upcoming.filter((item) => !item.isJingle).slice(0, LISTED_TRACK_COUNT);
  const { events: upcomingEvents, nextEventId } = pickUpcomingPrograms(
    timeline.scheduleEvents,
    timeline.nowUtcMs,
  );
  const liveState = timeline.liveState;
  const currentTrack = timeline.currentTrack;
  const displayTitle = currentTrack?.title ?? playerTrack?.title ?? '—';
  const displayArtist =
    currentTrack?.artist ??
    playerTrack?.artist ??
    (stationLoading ? 'Loading station…' : 'No track playing');
  const currentTrackId = currentTrack?.trackId ?? '';
  const likeTrackIds = useMemo(() => (currentTrackId ? [currentTrackId] : []), [currentTrackId]);
  const {
    isLiked,
    getLikeCount,
    toggleLike,
    loaded: likesLoaded,
    loading: likesLoading,
    error: likesLoadError,
    incomplete: likesIncomplete,
  } = useLikes(likeTrackIds, { enabled: useStartupSettled() });
  // Before the records are known, a click could publish a Like that exists.
  const likesPending = likesLoading || (!likesLoaded && !likesLoadError);
  const [likeError, setLikeError] = useState<string | null>(null);
  // The Like waits for the account, and for that account's earlier Likes.
  const [pendingLikeId, setPendingLikeId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [detailTrack, setDetailTrack] = useState<Track | null>(null);
  const hasNoStation = timeline.stationLoaded && !station && !timeline.stationLoading;

  useEffect(() => {
    if (timeline.upcoming.length > 0) {
      recordStartupEvent('COMING_UP_USABLE', {
        completion: 'success',
        resultCount: timeline.upcoming.length,
      });
    }
  }, [timeline.upcoming.length]);

  useEffect(() => {
    if (timeline.dataLoaded || timeline.dataError) {
      recordStartupEvent('SCHEDULE_USABLE', {
        completion: timeline.dataError
          ? 'error'
          : timeline.scheduleEvents.length > 0
            ? 'success'
            : 'empty',
        resultCount: timeline.scheduleEvents.length,
        detail: timeline.dataError ?? undefined,
      });
    }
  }, [timeline.dataError, timeline.dataLoaded, timeline.scheduleEvents.length]);

  const submitLike = async (trackId: string) => {
    try {
      setLikeError(null);
      await toggleLike(trackId);
    } catch (error) {
      setLikeError(error instanceof Error ? error.message : 'Failed to update Like.');
    }
  };

  const handleLike = () => {
    if (!currentTrackId) return;
    if (auth.status === 'authenticated') {
      void submitLike(currentTrackId);
      return;
    }

    setLikeError(null);
    setPendingLikeId(currentTrackId);
    if (auth.status !== 'loading') connect();
  };

  useEffect(() => {
    if (!pendingLikeId || auth.status === 'loading') return;
    setPendingLikeId(null);
    if (auth.status !== 'authenticated') {
      setLikeError('Connect your Qortal account to Like tracks.');
    } else if (!isLiked(pendingLikeId)) {
      // Already liked earlier: a toggle would take that Like back.
      void submitLike(pendingLikeId);
    }
    // Runs once per answer from Hub.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.status, pendingLikeId]);

  return (
    <PageShell title={displayStation?.name ?? 'NodeFM Radio'} hideTitle>
      <div className="radio-page">
        {/* Now Playing Section */}
        <section className="radio-page__hero" aria-label="Now playing">
          <div className="radio-page__hero-signal" aria-hidden="true" />
          <StageEffects />
          <div className="radio-page__now-playing">
            <div className="now-playing__cover">
              <CoverImage
                className="now-playing__cover-image"
                src={playerTrack?.coverUrl}
                fallback={
                  <div className="now-playing__cover-placeholder" aria-hidden="true">
                    <span className="signal-cover__core signal-cover__core--lg" />
                  </div>
                }
              />
            </div>
            <div className="now-playing__info">
              <div className="now-playing__status-row">
                <span
                  className={`now-playing__live-badge${
                    liveState?.mode === 'scheduled' ? ' now-playing__live-badge--scheduled' : ''
                  }`}
                >
                  {liveState?.mode === 'scheduled' ? 'SCHEDULED' : 'AutoDJ-LIVE'}
                </span>
              </div>
              <h2 className="now-playing__title">{displayTitle}</h2>
              <p className="now-playing__artist">{displayArtist}</p>
              {/* Next to the title: a filler may be audible instead of this track. */}
              <LiveRadioLoadingIndicator />
              {liveState?.programTitle && (
                <p className="now-playing__program">{liveState.programTitle}</p>
              )}
              <StationMusicScopeBadge musicScope={displayStation?.musicScope} />
              {currentTrack && (
                <p className="now-playing__track-time">
                  {formatDurationMs(currentTrack.durationMs)} track duration
                </p>
              )}
              {(currentTrack || station) && (
                <div className="now-playing__actions">
                  {currentTrack && (
                    <button
                      className={`button ${
                        isLiked(currentTrack.trackId) ? 'button--liked' : 'button--like'
                      }`}
                      type="button"
                      onClick={handleLike}
                      aria-pressed={isLiked(currentTrack.trackId)}
                      disabled={likesPending || pendingLikeId !== null}
                    >
                      <span className="now-playing__like-icon" aria-hidden="true">
                        {isLiked(currentTrack.trackId) ? '♥' : '♡'}
                      </span>
                      <span>{isLiked(currentTrack.trackId) ? 'Liked' : 'Like'}</span>
                      <span className="now-playing__like-count">
                        {likesPending ? '…' : getLikeCount(currentTrack.trackId)}
                      </span>
                    </button>
                  )}
                  <button
                    className="button button--secondary now-playing__more"
                    type="button"
                    aria-expanded={moreOpen}
                    aria-controls="now-playing-more"
                    onClick={() => setMoreOpen((open) => !open)}
                  >
                    {moreOpen ? 'Less' : 'More'}
                  </button>
                  <div
                    id="now-playing-more"
                    className={`now-playing__more-actions${
                      moreOpen ? ' now-playing__more-actions--open' : ''
                    }`}
                  >
                    {currentTrack && (
                      <button
                        className="button button--secondary"
                        type="button"
                        onClick={() => setDetailTrack(currentTrack)}
                      >
                        Track Details
                      </button>
                    )}
                    {station?.messagingEnabled && (
                      <button
                        className="button button--secondary"
                        type="button"
                        onClick={() => setMessageOpen(true)}
                      >
                        Message Owner
                      </button>
                    )}
                    {station?.tipsEnabled && (
                      <button
                        className="button button--secondary"
                        type="button"
                        onClick={() => setTipOpen(true)}
                      >
                        Tip Station
                      </button>
                    )}
                    {station && (
                      <button
                        className="button button--secondary"
                        type="button"
                        onClick={() => setShareOpen(true)}
                      >
                        Share
                      </button>
                    )}
                  </div>
                </div>
              )}
              {currentTrack && (likeError || likesLoadError || likesIncomplete) ? (
                <div className="now-playing__action-errors">
                  {likeError ? <p className="now-playing__error">{likeError}</p> : null}
                  {likesLoadError ? (
                    <p className="now-playing__error">Like data unavailable: {likesLoadError}</p>
                  ) : null}
                  {likesIncomplete ? (
                    <p className="now-playing__error">
                      Like data is incomplete and may not reflect all Likes.
                    </p>
                  ) : null}
                </div>
              ) : null}
              {playbackError && (
                <p className="now-playing__error">
                  {playbackError}{' '}
                  <button className="button button--secondary" type="button" onClick={retry}>
                    Retry
                  </button>
                </p>
              )}
              {!playbackError && playbackWarning && (
                <p className="now-playing__error">{playbackWarning}</p>
              )}
              {timeline.stationError && (
                <p className="now-playing__error">
                  {timeline.stationError}{' '}
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={refreshStation}
                  >
                    Retry
                  </button>
                </p>
              )}
              {timeline.dataError && (
                <p className="now-playing__error">
                  {timeline.dataError}{' '}
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={timeline.refreshData}
                  >
                    Retry
                  </button>
                </p>
              )}
              {hasNoStation && (
                <p className="radio-page__placeholder">No station program is configured yet.</p>
              )}
            </div>
          </div>

          <div className="radio-page__notices">
            <StationNotices nowUtcMs={timeline.nowUtcMs} variant="aside" />
          </div>
        </section>

        <div className="radio-page__lists">
          {/* Upcoming Section */}
          <section className="radio-page__upcoming">
            <h3>
              Coming Up
              <span className="radio-page__section-context">
                {formatListenerTimeContext(listenerTimeZone)}
              </span>
            </h3>
            {timeline.dataLoading ? (
              <p className="radio-page__placeholder">Loading upcoming tracks…</p>
            ) : comingUp.length > 0 ? (
              <ol className="radio-page__upcoming-list">
                {comingUp.map((item, index) => (
                  <li key={`${item.expectedStartUtcMs}-${item.trackId}-${index}`}>
                    <span className="radio-page__upcoming-track">
                      {item.title ?? item.trackId}
                      {item.artist ? ` — ${item.artist}` : ''}
                    </span>
                    <span
                      className="radio-page__upcoming-time"
                      title={formatOtherClocks(item.expectedStartUtcMs, stationTimeZone)}
                    >
                      {formatStationTimeInput(item.expectedStartUtcMs, listenerTimeZone)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="radio-page__placeholder">No upcoming tracks available.</p>
            )}
          </section>

          {/* Recently Played Section */}
          {timeline.recent.length > 0 && (
            <section className="radio-page__recent">
              <h3>
                Recently Played
                <span className="radio-page__section-context">
                  {formatListenerTimeContext(listenerTimeZone)}
                </span>
              </h3>
              <ol className="radio-page__upcoming-list">
                {timeline.recent.map((item) => (
                  <li key={item.startedUtcMs}>
                    <button
                      className="radio-page__recent-track"
                      type="button"
                      onClick={() => setDetailTrack(item.track)}
                    >
                      {item.track.title}
                      {item.track.artist ? ` — ${item.track.artist}` : ''}
                    </button>
                    <span
                      className="radio-page__upcoming-time"
                      title={formatOtherClocks(item.startedUtcMs, stationTimeZone)}
                    >
                      {formatStationTimeInput(item.startedUtcMs, listenerTimeZone)}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        {/* Schedule Section */}
        <section className="radio-page__schedule">
          <h3>Upcoming Schedule</h3>
          {upcomingEvents.length === 0 ? (
            <p className="radio-page__placeholder">No scheduled programs available.</p>
          ) : (
            <ol className="radio-page__upcoming-list">
              {upcomingEvents.map((event) => {
                const display = formatListenerSchedule(
                  event.startUtc,
                  event.endUtc,
                  listenerTimeZone,
                  stationTimeZone,
                );

                if (Date.parse(event.startUtc) <= timeline.nowUtcMs) {
                  return (
                    <li key={event.eventId} className="radio-page__upcoming-on-air">
                      <span className="radio-page__upcoming-track">
                        {event.title ?? 'Scheduled program'}
                      </span>
                      <span
                        className="radio-page__on-air-badge"
                        title={`${display.date} · ${display.timeRange} · ${display.duration}`}
                      >
                        ON AIR
                      </span>
                    </li>
                  );
                }

                if (event.eventId === nextEventId) {
                  return (
                    <li key={event.eventId} className="radio-page__upcoming-next">
                      <span className="radio-page__upcoming-track">
                        {event.title ?? 'Scheduled program'}
                      </span>
                      <span
                        className="radio-page__upcoming-time"
                        title={`${display.date} · ${display.timeRange}`}
                      >
                        <span className="radio-page__countdown">
                          Time remaining to start show:{' '}
                          <strong>
                            {formatTimeUntil(Date.parse(event.startUtc), timeline.nowUtcMs)}
                          </strong>
                        </span>{' '}
                        · {display.duration}
                      </span>
                    </li>
                  );
                }

                return (
                  <li key={event.eventId}>
                    <span className="radio-page__upcoming-track">
                      {event.title ?? 'Scheduled program'}
                    </span>
                    <span className="radio-page__upcoming-time radio-page__upcoming-time--stacked">
                      <span className="radio-page__upcoming-time-main">
                        {display.date} · {display.timeRange} · {display.duration}
                      </span>
                      {display.station && (
                        <span className="radio-page__upcoming-time-station">{display.station}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <Link className="radio-page__schedule-link" to="/schedule">
            Full schedule →
          </Link>
        </section>
      </div>
      {station && messageOpen && (
        <MessageOwnerModal station={station} onClose={() => setMessageOpen(false)} />
      )}
      {station && tipOpen && <TipOwnerModal station={station} onClose={() => setTipOpen(false)} />}
      {shareOpen && <ShareModal target={{ kind: 'app' }} onClose={() => setShareOpen(false)} />}
      {detailTrack && <TrackDetailModal track={detailTrack} onClose={() => setDetailTrack(null)} />}
    </PageShell>
  );
}
