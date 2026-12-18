import { Spinner } from '../components/Spinner';
/* ============================================================
 * NodeFM Station — Listener Playlist Detail Page
 *
 * Playback/detail view for a published listener-owned playlist.
 * Missing canonical Station Tracks are shown honestly and skipped
 * during personal playlist playback; historical versions remain
 * immutable.
 * ============================================================ */

import { useCallback, useEffect, useState, useRef } from 'react';
import { resolvePlaylistAudio } from '../features/playlists/services/playlistAudio';
import { useParams } from 'react-router-dom';
import { PageShell } from '../components/PageShell';
import { LoadingState } from '../components/LoadingState';
import { ErrorState } from '../components/ErrorState';
import { ConnectAccount } from '../components/ConnectAccount';
import { useAccountRequest, useAuth } from '../app/providers/authContext';
import { useStation } from '../features/station';
import { useLiveRadioControls } from '../features/radio/player';
import { isPlaybackActive, usePlayerStateSelector, type PlayerState } from '../audio';
import { formatDurationMs } from '../utils/duration';
import { TrackDetailModal } from '../features/tracks';
import { TrackDownloadButton } from '../features/tracks/components/TrackDownloadButton';
import type { Track } from '../types/domain';
import {
  loadListenerPlaylistDetail,
  type ListenerPlaylistDetailResult,
} from '../features/listener-playlists/services/listenerPlaylistDetailService';
import { PaginationControls, paginateItems, usePagination } from '../features/pagination';

const selectMode = (state: PlayerState) => state.mode;
const selectCurrentTrack = (state: PlayerState) => state.currentTrack;
const selectPlaybackState = (state: PlayerState) => state.playbackState;
const selectPlaylistQueue = (state: PlayerState) => state.playlistQueue;
const selectError = (state: PlayerState) => state.error;

export default function ListenerPlaylistDetailPage() {
  const { playlistId } = useParams<{ playlistId: string }>();
  const { auth, ownerName } = useAuth();
  const accountPending = auth.status === 'loading';
  const signedIn = auth.status === 'authenticated';
  useAccountRequest();
  const { publisherName: stationPublisherName, loading: stationLoading } = useStation();
  const { playPlaylist, togglePlayPause, playNext, playPrevious } = useLiveRadioControls();
  // Only the fields this page shows; progress ticks do not re-render it (B-06).
  const mode = usePlayerStateSelector(selectMode);
  const currentTrack = usePlayerStateSelector(selectCurrentTrack);
  const playbackState = usePlayerStateSelector(selectPlaybackState);
  const playlistQueue = usePlayerStateSelector(selectPlaylistQueue);
  const playerError = usePlayerStateSelector(selectError);

  const [result, setResult] = useState<ListenerPlaylistDetailResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvingAudio, setResolvingAudio] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [detailTrack, setDetailTrack] = useState<Track | null>(null);

  const load = useCallback(async (listenerName: string, stationName: string, id: string) => {
    setLoading(true);
    setError(null);
    setResult(null);
    setStartError(null);

    try {
      setResult(await loadListenerPlaylistDetail(listenerName, stationName, id));
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Failed to load listener playlist.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (stationLoading || accountPending || !signedIn) return;

    if (!ownerName || !stationPublisherName || !playlistId) {
      setLoading(false);
      setError('A registered Qortal name and station publisher are required.');
      return;
    }

    load(ownerName, stationPublisherName, playlistId);
  }, [load, ownerName, playlistId, accountPending, signedIn, stationLoading, stationPublisherName]);

  // A newer request, or leaving the page, cancels the one that is waiting.
  const startRequestRef = useRef(0);
  useEffect(
    () => () => {
      startRequestRef.current += 1;
    },
    [],
  );

  const startPlayback = useCallback(
    async (shuffle: boolean) => {
      if (result?.status !== 'ready') return;

      const request = ++startRequestRef.current;
      const isCancelled = () => request !== startRequestRef.current;
      setResolvingAudio(true);
      setStartError(null);

      const resolution = await resolvePlaylistAudio(result.detail.tracks, { isCancelled });
      if (isCancelled()) return;
      setResolvingAudio(false);

      if (resolution.tracks.length === 0) {
        setStartError('No available tracks in this playlist.');
        return;
      }

      playPlaylist(resolution.tracks, {
        startIndex: resolution.startIndex,
        autoplay: true,
        shuffle,
        loop: false,
      });
    },
    [playPlaylist, result],
  );

  const readyDetail = result?.status === 'ready' ? result.detail : undefined;
  const readyTracks = readyDetail?.tracks ?? [];
  const pagination = usePagination(readyTracks.length);
  const pageTracks = paginateItems(readyTracks, pagination.pageIndex, pagination.pageSize);

  if (!accountPending && !signedIn) {
    return (
      <PageShell title="Listener Playlist">
        <ConnectAccount message="Connect your Qortal account to play your playlists." />
      </PageShell>
    );
  }

  if (loading || (stationLoading && !result && !error)) {
    return (
      <PageShell title="Listener Playlist">
        <LoadingState message="Loading playlist…" />
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell title="Listener Playlist">
        <ErrorState message="Failed to load listener playlist." detail={error} />
      </PageShell>
    );
  }

  if (!result) {
    return (
      <PageShell title="Listener Playlist">
        <ErrorState message="Listener playlist is unavailable." />
      </PageShell>
    );
  }

  if (result.status === 'not-found' || result.status === 'version-missing') {
    return (
      <PageShell title="Listener Playlist">
        <ErrorState message="Playlist is unavailable." detail={result.message} />
      </PageShell>
    );
  }

  if (result.status === 'version-malformed') {
    return (
      <PageShell title="Listener Playlist">
        <ErrorState message="Playlist version is malformed." detail={result.message} />
      </PageShell>
    );
  }

  if (result.status === 'tracks-unavailable') {
    return (
      <PageShell title="Listener Playlist">
        <div className="listener-playlist-detail">
          <div className="listener-playlist-detail__header">
            <div className="listener-playlist-detail__info">
              <h2>Playlist Version</h2>
              <p className="listener-playlist-detail__meta">
                {result.version.tracks.length} tracks ·{' '}
                {formatDurationMs(result.version.totalDurationMs)}
              </p>
              <p className="listener-playlist-detail__owner">by {ownerName}</p>
            </div>
          </div>
          <p className="listener-playlist-detail__warning">
            {result.failedTrackIds.length} track
            {result.failedTrackIds.length === 1 ? '' : 's'} unavailable.
          </p>
          <ol className="playlist-detail__track-list">
            {result.version.tracks.map((track, index) => (
              <li key={`${track.trackId}-${index}`} className="playlist-detail__track">
                <span className="playlist-detail__track-index">{index + 1}</span>
                <span className="playlist-detail__track-title">
                  {result.failedTrackIds.includes(track.trackId)
                    ? 'Track unavailable'
                    : track.trackId}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </PageShell>
    );
  }

  const { playlist, version, tracks } = result.detail;
  const unavailable: string[] = [];

  return (
    <PageShell title={playlist.title}>
      <div className="listener-playlist-detail">
        <div className="listener-playlist-detail__header">
          <div className="listener-playlist-detail__info">
            <h2>{playlist.title}</h2>
            {playlist.description && <p>{playlist.description}</p>}
            <p className="listener-playlist-detail__meta">
              {version.tracks.length} tracks · {formatDurationMs(version.totalDurationMs)}
            </p>
            <p className="listener-playlist-detail__owner">by {ownerName}</p>
          </div>
        </div>

        <section className="playlist-controls">
          <button
            className="button button--primary"
            type="button"
            onClick={() => startPlayback(false)}
            disabled={resolvingAudio}
          >
            {resolvingAudio ? (
              <>
                <Spinner /> Preparing audio
              </>
            ) : (
              'Play'
            )}
          </button>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => startPlayback(true)}
            disabled={resolvingAudio}
          >
            Shuffle Play
          </button>
          {mode === 'PLAYLIST' && (
            <>
              <button
                className="button button--secondary"
                type="button"
                onClick={togglePlayPause}
                disabled={!currentTrack}
              >
                {isPlaybackActive(playbackState) ? 'Pause' : 'Play'}
              </button>
              <button
                className="button button--secondary"
                type="button"
                onClick={playPrevious}
                disabled={!playlistQueue}
              >
                Previous
              </button>
              <button
                className="button button--secondary"
                type="button"
                onClick={playNext}
                disabled={!playlistQueue}
              >
                Next
              </button>
            </>
          )}
          {startError && <p className="form-error">{startError}</p>}
          {playerError && <p className="form-error">{playerError}</p>}
        </section>

        <section className="playlist-detail__tracks">
          <h3>Tracks</h3>
          {unavailable.length > 0 ? (
            <p className="listener-playlist-detail__warning">
              {unavailable.length} track{unavailable.length === 1 ? '' : 's'} unavailable. Playback
              will skip unavailable tracks.
            </p>
          ) : null}
          <ol className="playlist-detail__track-list">
            {pageTracks.map((entry, index) => {
              const trackIndex = pagination.pageIndex * pagination.pageSize + index;
              const isUnavailable = unavailable.includes(entry.track.trackId);

              return (
                <li
                  key={`${entry.track.trackId}-${trackIndex}`}
                  className={`playlist-detail__track${
                    entry.track.trackId === currentTrack?.trackId
                      ? ' playlist-detail__track--playing'
                      : ''
                  }`}
                >
                  <span className="playlist-detail__track-index">{trackIndex + 1}</span>
                  <span className="playlist-detail__track-title">
                    {isUnavailable
                      ? 'Track unavailable'
                      : `${entry.track.title}${entry.track.artist ? ` — ${entry.track.artist}` : ''}`}
                  </span>
                  <span className="playlist-detail__track-duration">
                    {isUnavailable ? '—' : formatDurationMs(entry.track.durationMs)}
                  </span>
                  {!isUnavailable && (
                    <span className="playlist-detail__track-tools">
                      <TrackDownloadButton track={entry.track} />
                      <button
                        className="button button--secondary playlist-detail__track-info"
                        type="button"
                        aria-label={`${entry.track.title} track details`}
                        onClick={() => setDetailTrack(entry.track)}
                      >
                        ℹ
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          {tracks.length > 0 ? (
            <PaginationControls
              totalItems={tracks.length}
              pageIndex={pagination.pageIndex}
              pageSize={pagination.pageSize}
              onPageChange={pagination.setPageIndex}
              onPageSizeChange={pagination.setPageSize}
            />
          ) : null}
        </section>
        {detailTrack && (
          <TrackDetailModal track={detailTrack} onClose={() => setDetailTrack(null)} />
        )}
      </div>
    </PageShell>
  );
}
