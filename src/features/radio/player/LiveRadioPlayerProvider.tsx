/* ============================================================
 * NodeFM Station — Live Radio Player Provider
 *
 * Mounts one live-radio controller above route-level pages so
 * timeline/audio sync survives internal navigation.
 * ============================================================ */

import { useMemo, type ReactNode } from 'react';
import {
  RadioPlayerContext,
  RadioPlayerControlsContext,
  RadioTimelineStateContext,
  type LiveRadioControls,
  type LiveRadioTimelineState,
} from './radioPlayerContext';
import { useLiveRadioPlayer } from './useLiveRadioPlayer';

export function LiveRadioPlayerProvider({ children }: { children: ReactNode }) {
  const controller = useLiveRadioPlayer();
  const {
    timeline,
    playbackError,
    playbackWarning,
    preparation,
    filler,
    togglePlayPause,
    playPlaylist,
    playNext,
    playPrevious,
    togglePlaylistShuffle,
    togglePlaylistLoop,
    seek,
    returnToLive,
    setVolume,
    toggleMute,
    retry,
  } = controller;

  const controls = useMemo<LiveRadioControls>(
    () => ({
      togglePlayPause,
      playPlaylist,
      playNext,
      playPrevious,
      togglePlaylistShuffle,
      togglePlaylistLoop,
      seek,
      returnToLive,
      setVolume,
      toggleMute,
      retry,
    }),
    [
      togglePlayPause,
      playPlaylist,
      playNext,
      playPrevious,
      togglePlaylistShuffle,
      togglePlaylistLoop,
      seek,
      returnToLive,
      setVolume,
      toggleMute,
      retry,
    ],
  );

  const timelineState = useMemo<LiveRadioTimelineState>(
    () => ({ timeline, playbackError, playbackWarning, preparation, filler }),
    [timeline, playbackError, playbackWarning, preparation, filler],
  );

  return (
    <RadioPlayerControlsContext.Provider value={controls}>
      <RadioTimelineStateContext.Provider value={timelineState}>
        <RadioPlayerContext.Provider value={controller}>{children}</RadioPlayerContext.Provider>
      </RadioTimelineStateContext.Provider>
    </RadioPlayerControlsContext.Provider>
  );
}
