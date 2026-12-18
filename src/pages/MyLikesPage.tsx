/* ============================================================
 * NodeFM Station — My Likes
 *
 * The station tracks the listener has liked, newest Like first.
 * They can be played, downloaded, added to a playlist one by one,
 * or turned into a new playlist draft at once.
 * ============================================================ */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageShell } from '../components/PageShell';
import { LoadingState } from '../components/LoadingState';
import { ErrorState } from '../components/ErrorState';
import { ConnectAccount } from '../components/ConnectAccount';
import { useAccountRequest, useAuth } from '../app/providers/authContext';
import { useLikes } from '../features/likes';
import { useLibrary } from '../hooks/useLibrary';
import { useListenerPlaylists } from '../features/listener-playlists';
import { useLiveRadioControls } from '../features/radio/player';
import { resolvePlaylistAudio } from '../features/playlists/services/playlistAudio';
import { TrackCover } from '../features/library/components/TrackCover';
import { TrackDetailModal } from '../features/tracks';
import { TrackDownloadButton } from '../features/tracks/components/TrackDownloadButton';
import { AddToMyPlaylistButton } from '../features/listener-playlists/components/AddToMyPlaylistButton';
import { PaginationControls, paginateItems, usePagination } from '../features/pagination';
import { formatDurationMs } from '../utils/duration';
import type { Track } from '../types/domain';

const NO_TRACK_IDS: string[] = [];

export default function MyLikesPage() {
  const navigate = useNavigate();
  const { auth } = useAuth();
  useAccountRequest();
  const signedIn = auth.status === 'authenticated';
  const likes = useLikes(NO_TRACK_IDS, { enabled: signedIn });
  const { tracks: libraryTracks, loaded: libraryLoaded } = useLibrary();
  const { hasRegisteredName, createDraft, addTracks } = useListenerPlaylists();
  const { playPlaylist } = useLiveRadioControls();

  const [detailTrack, setDetailTrack] = useState<Track | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const libraryById = useMemo(
    () => new Map(libraryTracks.map((track) => [track.trackId, track])),
    [libraryTracks],
  );
  const likedTracks = useMemo(
    () => likes.likedTrackIds.flatMap((id) => libraryById.get(id) ?? []),
    [likes.likedTrackIds, libraryById],
  );
  const removedCount = libraryLoaded ? likes.likedTrackIds.length - likedTracks.length : 0;

  const pagination = usePagination(likedTracks.length);
  const pageTracks = paginateItems(likedTracks, pagination.pageIndex, pagination.pageSize);
  const offset = pagination.pageIndex * pagination.pageSize;

  const startRequestRef = useRef(0);
  useEffect(
    () => () => {
      startRequestRef.current += 1;
    },
    [],
  );

  const play = useCallback(
    async (startIndex: number) => {
      const request = ++startRequestRef.current;
      const isCancelled = () => request !== startRequestRef.current;
      setBusy(true);
      setMessage(null);
      const resolution = await resolvePlaylistAudio(
        likedTracks.map((track) => ({ track })),
        { startIndex, isCancelled },
      );
      if (isCancelled()) return;
      setBusy(false);
      if (resolution.tracks.length === 0) {
        setMessage('None of these tracks is ready for playback yet. Try again shortly.');
        return;
      }
      playPlaylist(resolution.tracks, {
        startIndex: resolution.startIndex,
        autoplay: true,
        shuffle: false,
        loop: false,
      });
    },
    [likedTracks, playPlaylist],
  );

  const makePlaylist = () => {
    try {
      const draft = createDraft({ title: 'My Likes', description: '', visibility: 'private' });
      addTracks(
        draft,
        likedTracks.map((track) => ({
          trackId: track.trackId,
          durationMs: track.durationMs,
          title: track.title,
          artist: track.artist,
        })),
      );
      navigate(`/my-playlists/${draft.playlistId}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'The playlist could not be created.');
    }
  };

  if (auth.status === 'loading') {
    return (
      <PageShell title="My Likes">
        <LoadingState message="Checking Qortal identity…" />
      </PageShell>
    );
  }

  if (!signedIn) {
    return (
      <PageShell title="My Likes">
        <ConnectAccount message="Connect your Qortal account to see the tracks you liked." />
      </PageShell>
    );
  }

  if (likes.error && !likes.loaded) {
    return (
      <PageShell title="My Likes">
        <ErrorState
          message="Failed to load your Likes."
          detail={likes.error}
          onRetry={likes.refresh}
        />
      </PageShell>
    );
  }

  if (!likes.loaded || !libraryLoaded) {
    return (
      <PageShell title="My Likes">
        <LoadingState message="Loading your Likes…" />
      </PageShell>
    );
  }

  return (
    <PageShell title="My Likes">
      <div className="my-likes">
        <div className="my-playlists__toolbar my-likes__toolbar">
          <button
            className="button button--primary"
            type="button"
            disabled={busy || likedTracks.length === 0}
            onClick={() => void play(0)}
          >
            {busy ? 'Preparing…' : 'Play all'}
          </button>
          <button
            className="button button--secondary"
            type="button"
            disabled={likedTracks.length === 0 || !hasRegisteredName}
            onClick={makePlaylist}
            title={
              hasRegisteredName ? undefined : 'A registered Qortal name is needed for playlists.'
            }
          >
            Make a playlist from these
          </button>
          <span className="my-playlists__count">
            {likedTracks.length} liked track{likedTracks.length === 1 ? '' : 's'}
          </span>
        </div>

        {likes.incomplete && (
          <p className="form-error">Some Likes could not be loaded. The list may be incomplete.</p>
        )}
        {removedCount > 0 && (
          <p className="my-likes__note">
            {removedCount} liked track{removedCount === 1 ? ' is' : 's are'} no longer in the
            station library.
          </p>
        )}
        {message && <p className="form-error">{message}</p>}

        {likedTracks.length === 0 ? (
          <p className="my-playlists__empty">
            You have not liked any tracks yet. Press ♡ Like on the radio page to keep a track here.
          </p>
        ) : (
          <ol className="playlist-detail__track-list my-likes__list">
            {pageTracks.map((track, index) => (
              <li key={track.trackId} className="playlist-detail__track my-likes__track">
                <TrackCover
                  cover={track.cover}
                  className="my-likes__cover"
                  alt=""
                  placeholder={<span className="my-likes__cover" aria-hidden="true" />}
                />
                <span className="playlist-detail__track-title">
                  {track.title}
                  {track.artist ? ` — ${track.artist}` : ''}
                </span>
                <span className="playlist-detail__track-duration">
                  {formatDurationMs(track.durationMs)}
                </span>
                <span className="playlist-detail__track-tools">
                  <AddToMyPlaylistButton track={track} />
                  <TrackDownloadButton track={track} />
                  <button
                    className="button button--secondary playlist-detail__track-info"
                    type="button"
                    aria-label={`${track.title} track details`}
                    onClick={() => setDetailTrack(track)}
                  >
                    ℹ
                  </button>
                </span>
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void play(offset + index)}
                >
                  Play
                </button>
              </li>
            ))}
          </ol>
        )}

        {likedTracks.length > 0 && (
          <PaginationControls
            totalItems={likedTracks.length}
            pageIndex={pagination.pageIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPageIndex}
            onPageSizeChange={pagination.setPageSize}
          />
        )}

        {detailTrack && (
          <TrackDetailModal track={detailTrack} onClose={() => setDetailTrack(null)} />
        )}
      </div>
    </PageShell>
  );
}
