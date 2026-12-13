/* ============================================================
 * NodeFM Station — useMediaSession
 *
 * Shows the current track on the lock screen and in the system media
 * controls, and lets their buttons and headset keys control playback.
 * ============================================================ */

import { useEffect } from 'react';
import { isPlaybackActive, type PlayerState } from '../../../audio/playbackTypes';

type MediaSessionControls = {
  togglePlayPause: () => void;
  playNext: () => void;
  playPrevious: () => void;
};

function mediaSession(): MediaSession | null {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator
    ? navigator.mediaSession
    : null;
}

function setHandler(action: MediaSessionAction, handler: (() => void) | null): void {
  try {
    mediaSession()?.setActionHandler(action, handler);
  } catch {
    // This browser does not know the action.
  }
}

export function useMediaSession(playerState: PlayerState, controls: MediaSessionControls): void {
  const { togglePlayPause, playNext, playPrevious } = controls;
  const track = playerState.currentTrack;
  const title = track?.title;
  const artist = track?.artist;
  const coverUrl = track?.coverUrl;
  const active = isPlaybackActive(playerState.playbackState);
  const isPlaylist = playerState.mode === 'PLAYLIST';

  useEffect(() => {
    const session = mediaSession();
    if (!session || typeof MediaMetadata === 'undefined') return;
    session.metadata = title
      ? new MediaMetadata({
          title,
          artist: artist ?? '',
          album: 'NodeFM',
          artwork: coverUrl ? [{ src: new URL(coverUrl, document.baseURI).href }] : [],
        })
      : null;
  }, [title, artist, coverUrl]);

  useEffect(() => {
    const session = mediaSession();
    if (session) session.playbackState = title ? (active ? 'playing' : 'paused') : 'none';
    setHandler('play', title && !active ? togglePlayPause : null);
    setHandler('pause', title && active ? togglePlayPause : null);
  }, [title, active, togglePlayPause]);

  useEffect(() => {
    // The live program cannot be skipped.
    setHandler('nexttrack', isPlaylist ? playNext : null);
    setHandler('previoustrack', isPlaylist ? playPrevious : null);
  }, [isPlaylist, playNext, playPrevious]);
}
