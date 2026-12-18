import { Spinner } from '../components/Spinner';
/* ============================================================
 * NodeFM Station — Public Playlist Detail Page
 *
 * Resolves a public playlist's canonical immutable
 * PlaylistVersion, reconstructs its tracks, and exposes the
 * global AudioEngine's PLAYLIST controls.
 * ============================================================ */

import { useCallback, useEffect, useState, useRef } from 'react';
import { resolvePlaylistAudio } from '../features/playlists/services/playlistAudio';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/providers/authContext';
import { DeletePlaylistButton } from '../features/playlists/components/DeletePlaylistButton';
import { deleteListenerPlaylist } from '../features/listener-playlists/services/listenerPlaylistStore';
import { PageShell } from '../components/PageShell';
import { TrackCover } from '../features/library/components/TrackCover';
import { getOwnPlaylistCover } from '../features/playlists/services/playlistCoverService';
import { LoadingState } from '../components/LoadingState';
import { ErrorState } from '../components/ErrorState';
import { useStation } from '../features/station';
import { useLiveRadioControls } from '../features/radio/player';
import { isPlaybackActive, usePlayerStateSelector, type PlayerState } from '../audio';
import { formatDurationMs } from '../utils/duration';
import { TrackDetailModal } from '../features/tracks';
import { TrackDownloadButton } from '../features/tracks/components/TrackDownloadButton';
import { AddToMyPlaylistButton } from '../features/listener-playlists/components/AddToMyPlaylistButton';
import type { Track } from '../types/domain';
import {
  loadPublicPlaylistDetail,
  type PublicPlaylistDetail,
  type PublicPlaylistDetailResult,
} from '../features/playlists/services/publicPlaylistService';
import { PaginationControls, paginateItems, usePagination } from '../features/pagination';

const selectMode = (state: PlayerState) => state.mode;
const selectCurrentTrack = (state: PlayerState) => state.currentTrack;
const selectPlaylistModeState = (state: PlayerState) => (state.mode === 'PLAYLIST' ? state : null);

export default function PlaylistDetailPage() {
  const { playlistId } = useParams<{ playlistId: string }>();
  const [searchParams] = useSearchParams();
  const { publisherName, loading: stationLoading, canManage } = useStation();
  const { auth, ownerName } = useAuth();
  const navigate = useNavigate();
  const requestedKind = searchParams.get('kind') === 'listener' ? 'listener' : 'station';
  const {
    togglePlayPause,
    playPlaylist,
    playNext,
    playPrevious,
    togglePlaylistShuffle,
    togglePlaylistLoop,
    seek,
    returnToLive,
  } = useLiveRadioControls();
  // Subscribe to progress only while this page drives PLAYLIST playback; in
  // LIVE mode only track changes re-render the page (B-06).
  const mode = usePlayerStateSelector(selectMode);
  const currentTrack = usePlayerStateSelector(selectCurrentTrack);
  const playlistPlayer = usePlayerStateSelector(selectPlaylistModeState);

  const [result, setResult] = useState<PublicPlaylistDetailResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvingAudio, setResolvingAudio] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [detailTrack, setDetailTrack] = useState<Track | null>(null);
  const pagination = usePagination(result?.status === 'ready' ? result.detail.tracks.length : 0);

  const load = useCallback(
    async (publisher: string, id: string, kind: 'station' | 'listener') => {
      setLoading(true);
      setError(null);
      setResult(null);
      setStartError(null);

      try {
        setResult(await loadPublicPlaylistDetail(publisher, id, kind, publisherName ?? undefined));
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Failed to load playlist.');
      } finally {
        setLoading(false);
      }
    },
    [publisherName],
  );

  useEffect(() => {
    if (stationLoading) {
      return;
    }

    const effectivePublisherName = searchParams.get('publisher')?.trim() || publisherName;
    const kind = searchParams.get('kind') === 'listener' ? 'listener' : 'station';

    if (!effectivePublisherName || !playlistId) {
      setLoading(false);
      setError('No station publisher is available.');
      return;
    }

    load(effectivePublisherName, playlistId, kind);
  }, [load, playlistId, publisherName, searchParams, stationLoading]);

  const detail: PublicPlaylistDetail | null = result?.status === 'ready' ? result.detail : null;
  const pageTracks = detail
    ? paginateItems(detail.tracks, pagination.pageIndex, pagination.pageSize)
    : [];
  const trackOffset = pagination.pageIndex * pagination.pageSize;

  // A newer request, or leaving the page, cancels the one that is waiting.
  const startRequestRef = useRef(0);
  useEffect(
    () => () => {
      startRequestRef.current += 1;
    },
    [],
  );

  const startPlayback = useCallback(
    async (startIndex = 0) => {
      if (!detail) {
        return;
      }

      const request = ++startRequestRef.current;
      const isCancelled = () => request !== startRequestRef.current;
      setResolvingAudio(true);
      setStartError(null);

      const resolution = await resolvePlaylistAudio(detail.tracks, { startIndex, isCancelled });
      if (isCancelled()) return;

      setResolvingAudio(false);

      if (resolution.tracks.length === 0) {
        setStartError('No track in this playlist is ready for playback yet. Try again shortly.');
        return;
      }

      playPlaylist(resolution.tracks, {
        startIndex: resolution.startIndex,
        autoplay: true,
        shuffle: false,
        loop: false,
      });
    },
    [detail, playPlaylist],
  );

  const queue = playlistPlayer?.playlistQueue ?? null;
  const isPlaying = !!playlistPlayer && isPlaybackActive(playlistPlayer.playbackState);
  const currentOffsetSec = playlistPlayer?.currentOffsetSec ?? 0;
  const durationSec = currentTrack ? Math.max(0, currentTrack.durationMs / 1000) : 0;
  const offsetSec = Math.max(0, Math.min(currentOffsetSec, durationSec || currentOffsetSec));

  if (loading || (stationLoading && !result && !error)) {
    return (
      <PageShell title="Playlist">
        <LoadingState message="Loading playlist…" />
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell title="Playlist">
        <ErrorState
          message="Failed to load playlist."
          detail={error}
          onRetry={() => {
            const effectivePublisherName = searchParams.get('publisher')?.trim() || publisherName;
            const kind = searchParams.get('kind') === 'listener' ? 'listener' : 'station';
            if (effectivePublisherName && playlistId) {
              load(effectivePublisherName, playlistId, kind);
            }
          }}
        />
      </PageShell>
    );
  }

  if (!result) {
    return (
      <PageShell title="Playlist">
        <ErrorState message="Playlist is unavailable." />
      </PageShell>
    );
  }

  if (result.status !== 'ready') {
    return (
      <PageShell title="Playlist">
        <ErrorState
          message="Playlist is unavailable."
          detail={result.message}
          onRetry={() => {
            const effectivePublisherName = searchParams.get('publisher')?.trim() || publisherName;
            const kind = searchParams.get('kind') === 'listener' ? 'listener' : 'station';
            if (effectivePublisherName && playlistId) {
              load(effectivePublisherName, playlistId, kind);
            }
          }}
        />
      </PageShell>
    );
  }

  const { playlist, tracks, removedTrackIds } = result.detail;
  const listenerPublisher = result.detail.publisherName;
  // Your own listener playlist: the account that published it, under the name
  // it was published with.
  const ownListenerPlaylist =
    requestedKind === 'listener' &&
    auth.status === 'authenticated' &&
    auth.address === playlist.ownerAddress &&
    !!ownerName &&
    ownerName === listenerPublisher;
  const manageableStationPlaylist = requestedKind === 'station' && canManage;
  // The playing track's cover, otherwise the playlist's own cover, otherwise
  // the first track cover in the playlist.
  const playingTrack =
    mode === 'PLAYLIST'
      ? tracks.find((item) => item.track.trackId === currentTrack?.trackId)?.track
      : undefined;
  const cover =
    playingTrack?.cover ??
    getOwnPlaylistCover(playlist) ??
    tracks.find((item) => item.track.cover)?.track.cover;

  return (
    <PageShell title={playlist.title}>
      <div className="playlist-detail">
        <div className="playlist-detail__header">
          <TrackCover
            cover={cover}
            className="playlist-detail__cover"
            placeholder={
              <div className="playlist-detail__cover-placeholder" aria-hidden="true">
                <span className="signal-cover__core signal-cover__core--lg" />
              </div>
            }
          />
          <div className="playlist-detail__info">
            <h2 className="playlist-detail__title">{playlist.title}</h2>
            {playlist.description && (
              <p className="playlist-detail__description">{playlist.description}</p>
            )}
            <p className="playlist-detail__meta">
              {tracks.length} tracks ·{' '}
              {formatDurationMs(tracks.reduce((sum, entry) => sum + entry.track.durationMs, 0))}
            </p>
            {removedTrackIds.length > 0 && (
              <p className="playlist-detail__removed">
                {removedTrackIds.length === 1
                  ? '1 track was removed from the station and is left out.'
                  : `${removedTrackIds.length} tracks were removed from the station and are left out.`}
              </p>
            )}
            <p className="playlist-detail__publisher">Published by {listenerPublisher}</p>
            {(ownListenerPlaylist || manageableStationPlaylist) && (
              <div className="playlist-detail__owner-actions">
                <Link
                  className="button button--secondary"
                  to={
                    ownListenerPlaylist
                      ? `/my-playlists/${playlist.playlistId}`
                      : `/admin/playlists/${playlist.playlistId}`
                  }
                >
                  {ownListenerPlaylist ? 'Edit' : 'Edit in Admin'}
                </Link>
                {ownListenerPlaylist && ownerName && (
                  <DeletePlaylistButton
                    playlistTitle={playlist.title}
                    explanation={
                      <p>
                        The playlist disappears from Playlists and from My Playlists. Qortal keeps
                        every record, so it stays on QDN as a private, deleted playlist. A copy the
                        station already accepted stays with the station.
                      </p>
                    }
                    onDelete={() => deleteListenerPlaylist(playlist, ownerName)}
                    onDeleted={() => navigate('/my-playlists')}
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {mode === 'PLAYLIST' ? (
          <section className="playlist-controls">
            <button className="button button--secondary" type="button" onClick={returnToLive}>
              Return to Live
            </button>
            <button
              className="button button--primary"
              type="button"
              onClick={togglePlayPause}
              disabled={!currentTrack}
            >
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              className="button button--secondary"
              type="button"
              onClick={playPrevious}
              disabled={!queue}
            >
              Previous
            </button>
            <button
              className="button button--secondary"
              type="button"
              onClick={playNext}
              disabled={!queue}
            >
              Next
            </button>
            <button
              className={`button ${queue?.shuffleEnabled ? 'button--primary' : 'button--secondary'}`}
              type="button"
              onClick={togglePlaylistShuffle}
              disabled={!queue}
            >
              Shuffle {queue?.shuffleEnabled ? 'On' : 'Off'}
            </button>
            <button
              className={`button ${queue?.loopEnabled ? 'button--primary' : 'button--secondary'}`}
              type="button"
              onClick={togglePlaylistLoop}
              disabled={!queue}
            >
              Loop {queue?.loopEnabled ? 'On' : 'Off'}
            </button>
            {currentTrack && (
              <div className="playlist-controls__seek">
                <span>{formatDurationMs(Math.round(offsetSec * 1000))}</span>
                <input
                  type="range"
                  min="0"
                  max={Math.max(durationSec, 1)}
                  step="0.1"
                  value={offsetSec}
                  aria-label="Seek"
                  onChange={(event) => seek(Number(event.target.value))}
                />
                <span>{formatDurationMs(currentTrack.durationMs)}</span>
              </div>
            )}
            {startError && <p className="playlist-detail__error">{startError}</p>}
            {playlistPlayer?.error && (
              <p className="playlist-detail__error">{playlistPlayer.error}</p>
            )}
          </section>
        ) : (
          <section className="playlist-controls">
            <button
              className="button button--primary"
              type="button"
              onClick={() => startPlayback(0)}
              disabled={resolvingAudio}
            >
              {resolvingAudio ? (
                <>
                  <Spinner /> Preparing audio
                </>
              ) : (
                'Listen to Playlist'
              )}
            </button>
            {startError && <p className="playlist-detail__error">{startError}</p>}
          </section>
        )}

        <section className="playlist-detail__tracks">
          <h3>Tracks</h3>
          <ol className="playlist-detail__track-list">
            {pageTracks.map((entry, index) => {
              const trackIndex = trackOffset + index;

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
                    {entry.track.title}
                    {entry.track.artist ? ` — ${entry.track.artist}` : ''}
                  </span>
                  <span className="playlist-detail__track-duration">
                    {formatDurationMs(entry.track.durationMs)}
                  </span>
                  <span className="playlist-detail__track-tools">
                    {/* A station playlist holds station tracks only. */}
                    {requestedKind === 'station' && <AddToMyPlaylistButton track={entry.track} />}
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
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={() => startPlayback(trackIndex)}
                    disabled={resolvingAudio}
                  >
                    Play
                  </button>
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
