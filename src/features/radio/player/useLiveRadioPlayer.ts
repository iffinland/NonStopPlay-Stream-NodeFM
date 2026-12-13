/* ============================================================
 * NodeFM Station — useLiveRadioPlayer
 *
 * Bridges the pure radio timeline to the global AudioEngine.
 * The timeline says what should be live and at what offset;
 * this hook performs load/seek/resync and exposes a small set
 * of LIVE player controls.
 *
 * If the canonical current track is confirmed missing/unusable, the
 * player advances deterministically to the next playable candidate
 * without mutating the canonical timeline.
 * ============================================================ */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isPlaybackActive, type AudioTrack, type PlayerState } from '../../../audio/playbackTypes';
import { useAudioEngine, usePlayerState } from '../../../audio';
import type { Track } from '../../../types/domain';
import type { LiveState } from '../timeline';
import { useRadioTimeline } from '../hooks/useRadioTimeline';
import {
  getLivePlaybackRetryDelayMs,
  resolveLivePlaybackCandidate,
  shouldStartLivePlaybackResolution,
  type LivePlaybackCandidate,
} from './livePlaybackFallback';
import { resolveTrackCoverUrl, resolveTrackPlayback } from './resolveTrackPlayback';
import { shouldResyncLive } from './liveResync';
import { useFillerTrack } from './useFillerTrack';
import { useMediaSession } from './useMediaSession';
import { useWarmUpcoming, WARM_TRACK_COUNT } from './useWarmUpcoming';
import { getUpcomingPlaylistTracks } from '../../../audio/playlistQueue';
import { retryBackoffMs } from '../../../hooks/useBackoffRetry';
import type { QdnReadinessProgress } from '../../../qortium/qdn';
import { recordStartupEvent } from '../../../services/perf/startupDiagnostics';
import {
  controlQdnBackgroundAudio,
  getQdnBackgroundAudioStatus,
  isQdnBackgroundAudioSupported,
  startLiveBackgroundAudio,
} from './backgroundAudio';

const RETRY_DELAY_MS = 5_000;

function trackPlaybackSignature(track: Track): string {
  return [
    track.trackId,
    track.audio.service,
    track.audio.name,
    track.audio.identifier ?? '',
    track.updatedAt,
  ].join('\u0000');
}

function liveContextKey(
  live: LiveState | null,
  candidates: readonly LivePlaybackCandidate[],
): string | null {
  if (!live) {
    return null;
  }

  const candidateKey = candidates
    .map((candidate) =>
      [
        candidate.trackId,
        candidate.durationMs,
        candidate.trackStartUtcMs,
        candidate.trackEndUtcMs,
        candidate.metadata?.updatedAt ?? '',
        candidate.metadata?.audio.service ?? '',
        candidate.metadata?.audio.name ?? '',
        candidate.metadata?.audio.identifier ?? '',
      ].join('\u0000'),
    )
    .join('|');

  return [
    live.mode,
    live.trackId,
    live.sourceStartUtcMs,
    live.sourceEndUtcMs ?? '',
    live.trackStartUtcMs,
    live.trackEndUtcMs,
    live.nextTransitionUtcMs ?? '',
    candidateKey,
  ].join('\u0000');
}

function formatSkippedWarning(skippedTrackIds: readonly string[]): string | null {
  if (skippedTrackIds.length === 0) {
    return null;
  }

  return `Skipped unavailable track${skippedTrackIds.length === 1 ? '' : 's'}: ${skippedTrackIds.join(
    ', ',
  )}`;
}

/** Keep technical QDN coordinates out of the listener's message. */
function liveFailureMessage(message: string): string {
  return /^QDN resource is not ready/.test(message)
    ? 'The live track could not be downloaded yet. Retrying automatically.'
    : message;
}

/** The live track is being prepared; chunk counts are known once Core reports them. */
export type LivePreparation = { localChunkCount?: number; totalChunkCount?: number };

export type LiveRadioPlayer = {
  timeline: ReturnType<typeof useRadioTimeline>;
  playerState: PlayerState;
  playbackError: string | null;
  playbackWarning: string | null;
  /** Set while the live audio is being located or downloaded. */
  preparation: LivePreparation | null;
  /** Another station track that plays until the live track is downloaded. */
  filler: AudioTrack | null;
  togglePlayPause: () => void;
  playPlaylist: (
    tracks: readonly AudioTrack[],
    options?: {
      startIndex?: number;
      autoplay?: boolean;
      shuffle?: boolean;
      loop?: boolean;
    },
  ) => void;
  playNext: () => void;
  playPrevious: () => void;
  togglePlaylistShuffle: () => void;
  togglePlaylistLoop: () => void;
  seek: (offsetSec: number) => boolean;
  returnToLive: () => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  retry: () => void;
};

export function useLiveRadioPlayer(): LiveRadioPlayer {
  const timeline = useRadioTimeline();
  const engine = useAudioEngine();
  const playerState = usePlayerState();

  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [playbackWarning, setPlaybackWarning] = useState<string | null>(null);
  const [preparation, setPreparation] = useState<LivePreparation | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const playerStateRef = useRef(playerState);
  playerStateRef.current = playerState;

  const timelineLiveRef = useRef(timeline.liveState);
  timelineLiveRef.current = timeline.liveState;
  const timelineCurrentTrackRef = useRef(timeline.currentTrack);
  timelineCurrentTrackRef.current = timeline.currentTrack;
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const backgroundUpcomingRef = useRef(timeline.backgroundUpcoming);
  backgroundUpcomingRef.current = timeline.backgroundUpcoming;

  const loadedTrackIdRef = useRef<string | null>(null);
  const loadedSignatureRef = useRef<string | null>(null);
  const loadedContextKeyRef = useRef<string | null>(null);
  const loadedTrackStartRef = useRef<number | null>(null);
  const resolvingContextKeyRef = useRef<string | null>(null);
  const resolutionGenerationRef = useRef(0);
  const resolutionInFlightRef = useRef(false);
  const retryContextKeyRef = useRef<string | null>(null);
  const retryAfterUtcMsRef = useRef(0);
  const mediaFailuresRef = useRef(0);
  const unbufferedResyncAtRef = useRef(0);
  const userPausedRef = useRef(false);
  const firstPlayableRecordedRef = useRef(false);
  const backgroundHandoffRef = useRef(false);
  const backgroundTransitionRef = useRef(0);

  const playIfAllowed = useCallback(() => {
    if (!userPausedRef.current) {
      engine.play();
    }
  }, [engine]);

  const { filler, clearFiller } = useFillerTrack({
    engine,
    getPlayerState: () => playerStateRef.current,
    isWaitingForLive: () => {
      const { liveState, playbackCandidates } = timelineRef.current;
      return (
        playerStateRef.current.mode === 'LIVE' &&
        liveState !== null &&
        !userPausedRef.current &&
        loadedContextKeyRef.current !== liveContextKey(liveState, playbackCandidates)
      );
    },
    getTracks: () => ({
      all: timelineRef.current.stationTracks,
      liveTrackId: timelineRef.current.liveState?.trackId ?? null,
      upcoming: timelineRef.current.upcoming.map((item) => item.trackId),
    }),
    onStart: () => {
      loadedTrackIdRef.current = null;
      loadedSignatureRef.current = null;
      loadedContextKeyRef.current = null;
    },
  });

  const resolveLiveContext = useCallback(
    async (
      live: LiveState,
      candidates: readonly LivePlaybackCandidate[],
      contextKey: string,
      generation: number,
    ) => {
      try {
        const resolution = await resolveLivePlaybackCandidate(candidates, {
          startIndex: live.trackIndex,
          sourceEndUtcMs: live.sourceEndUtcMs,
          resolveTrack: (track) =>
            resolveTrackPlayback(track, {
              isCancelled: () => generation !== resolutionGenerationRef.current,
              onProgress: ({ localChunkCount, totalChunkCount }: QdnReadinessProgress) => {
                if (generation !== resolutionGenerationRef.current) return;
                setPreparation((previous) =>
                  previous?.localChunkCount === localChunkCount &&
                  previous?.totalChunkCount === totalChunkCount
                    ? previous
                    : { localChunkCount, totalChunkCount },
                );
              },
            }),
        });

        if (generation !== resolutionGenerationRef.current) {
          return;
        }

        if (playerStateRef.current.mode !== 'LIVE') {
          return;
        }

        const latestLive = timelineLiveRef.current;
        if (!latestLive || liveContextKey(latestLive, candidates) !== contextKey) {
          return;
        }

        if (resolution.status === 'fatal') {
          retryContextKeyRef.current = contextKey;
          retryAfterUtcMsRef.current = Date.now() + getLivePlaybackRetryDelayMs(resolution)!;
          setPlaybackError(liveFailureMessage(resolution.message));
          setPlaybackWarning(null);
          return;
        }

        if (resolution.status === 'no-playable-track') {
          retryContextKeyRef.current = contextKey;
          retryAfterUtcMsRef.current = Date.now() + getLivePlaybackRetryDelayMs(resolution)!;
          setPlaybackError('No playable tracks are currently available.');
          setPlaybackWarning(formatSkippedWarning(resolution.skippedTrackIds));
          return;
        }

        const isCanonical = resolution.track.trackId === latestLive.trackId;
        const offsetSec = isCanonical ? latestLive.offsetMs / 1000 : 0;

        loadedTrackIdRef.current = resolution.track.trackId;
        loadedSignatureRef.current = trackPlaybackSignature(resolution.track);
        loadedContextKeyRef.current = contextKey;
        loadedTrackStartRef.current = isCanonical ? latestLive.trackStartUtcMs : null;
        retryContextKeyRef.current = null;
        retryAfterUtcMsRef.current = 0;
        setPlaybackError(null);
        setPlaybackWarning(formatSkippedWarning(resolution.skippedTrackIds));

        if (!firstPlayableRecordedRef.current) {
          firstPlayableRecordedRef.current = true;
          recordStartupEvent('FIRST_PLAYABLE_LIVE_SOURCE', {
            completion: 'success',
            detail: resolution.track.trackId,
          });
        }

        unbufferedResyncAtRef.current = Date.now();
        clearFiller();
        engine.load(
          {
            url: resolution.playback.audioUrl,
            trackId: resolution.track.trackId,
            title: resolution.track.title,
            artist: resolution.track.artist,
            durationMs: resolution.track.durationMs,
          },
          offsetSec,
          { followClock: isCanonical },
        );

        void resolveTrackCoverUrl(resolution.track).then((coverUrl) => {
          if (coverUrl) {
            engine.updateTrackCover(resolution.track.trackId, coverUrl);
          }
        });

        playIfAllowed();
      } finally {
        if (generation === resolutionGenerationRef.current) {
          resolutionInFlightRef.current = false;
          resolvingContextKeyRef.current = null;
          setPreparation(null);
        }
      }
    },
    [clearFiller, engine, playIfAllowed],
  );

  const startResolution = useCallback(
    (live: LiveState, candidates: readonly LivePlaybackCandidate[], contextKey: string) => {
      resolutionGenerationRef.current += 1;
      const generation = resolutionGenerationRef.current;
      resolutionInFlightRef.current = true;
      resolvingContextKeyRef.current = contextKey;
      retryContextKeyRef.current = null;
      retryAfterUtcMsRef.current = 0;
      setPlaybackError(null);
      setPlaybackWarning(null);
      setPreparation({});
      void resolveLiveContext(live, candidates, contextKey, generation);
    },
    [resolveLiveContext],
  );

  const liveMode = timeline.liveState?.mode;
  const liveTrackId = timeline.liveState?.trackId;
  const liveTrackIndex = timeline.liveState?.trackIndex;
  const liveTrackStartUtcMs = timeline.liveState?.trackStartUtcMs;
  const liveTrackEndUtcMs = timeline.liveState?.trackEndUtcMs;
  const liveSourceEndUtcMs = timeline.liveState?.sourceEndUtcMs;

  useEffect(() => {
    if (playerState.mode !== 'LIVE') {
      return;
    }

    const live = timelineLiveRef.current;
    if (!live) {
      return;
    }

    const candidates = timeline.playbackCandidates;
    const contextKey = liveContextKey(live, candidates);

    // The schedule around the track changed, but not the track itself.
    const liveMetadata = candidates.find(
      (candidate) => candidate.trackIndex === live.trackIndex,
    )?.metadata;
    if (
      contextKey &&
      loadedContextKeyRef.current &&
      loadedContextKeyRef.current !== contextKey &&
      !resolutionInFlightRef.current &&
      loadedTrackIdRef.current === live.trackId &&
      loadedTrackStartRef.current === live.trackStartUtcMs &&
      liveMetadata &&
      loadedSignatureRef.current === trackPlaybackSignature(liveMetadata)
    ) {
      loadedContextKeyRef.current = contextKey;
      return;
    }

    if (
      !contextKey ||
      !shouldStartLivePlaybackResolution(
        contextKey,
        loadedContextKeyRef.current,
        resolvingContextKeyRef.current,
        retryContextKeyRef.current,
        retryAfterUtcMsRef.current,
        Date.now(),
      )
    ) {
      return;
    }

    startResolution(live, candidates, contextKey);
  }, [
    playerState.mode,
    liveMode,
    liveTrackId,
    liveTrackIndex,
    liveTrackStartUtcMs,
    liveTrackEndUtcMs,
    liveSourceEndUtcMs,
    timeline.playbackCandidates,
    retryNonce,
    startResolution,
  ]);

  useEffect(() => {
    if (playerState.mode !== 'LIVE') {
      return;
    }

    const live = timelineLiveRef.current;
    if (!live) {
      return;
    }

    const candidates = timeline.playbackCandidates;
    const contextKey = liveContextKey(live, candidates);

    if (!contextKey) {
      return;
    }

    // Retry poller for the current live context (B-07). Its dependencies are
    // stable between real transitions, so it now survives long enough to
    // fire. It is set up even while a resolution is in flight or the context
    // is loaded, because a resolution started in this same commit may still
    // fail; each tick re-checks those conditions itself.
    const timer = window.setInterval(() => {
      if (
        loadedContextKeyRef.current !== contextKey &&
        !resolutionInFlightRef.current &&
        (retryContextKeyRef.current !== contextKey || Date.now() >= retryAfterUtcMsRef.current)
      ) {
        setRetryNonce((value) => value + 1);
      }
    }, RETRY_DELAY_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [
    playerState.mode,
    liveMode,
    liveTrackId,
    liveTrackIndex,
    liveTrackStartUtcMs,
    liveTrackEndUtcMs,
    liveSourceEndUtcMs,
    timeline.playbackCandidates,
  ]);

  useEffect(() => {
    if (playerState.mode !== 'LIVE') {
      return;
    }

    const timer = window.setInterval(() => {
      const live = timelineLiveRef.current;
      if (!live || loadedTrackIdRef.current !== live.trackId) {
        return;
      }

      // Never seek while audio is still loading: each seek restarts the
      // download. Resuming from pause seeks by itself (togglePlayPause).
      if (playerStateRef.current.playbackState !== 'playing' || !engine.isSettled()) {
        return;
      }

      const expectedSec = live.offsetMs / 1000;
      const targetBuffered = engine.isBuffered(expectedSec);
      if (
        shouldResyncLive({
          expectedSec,
          actualSec: engine.getCurrentTime(),
          targetBuffered,
          msSinceUnbufferedResync: Date.now() - unbufferedResyncAtRef.current,
        })
      ) {
        if (!targetBuffered) unbufferedResyncAtRef.current = Date.now();
        engine.seek(expectedSec);
      }
    }, 1_000);

    return () => {
      window.clearInterval(timer);
    };
  }, [engine, playerState.mode, liveTrackId]);

  // A media error (network, node restart) leaves the element unusable.
  // Forget the loaded source so the retry poller resolves it again.
  useEffect(() => {
    if (playerState.mode !== 'LIVE') return;

    if (playerState.playbackState === 'playing') {
      // A playing filler says nothing about the live audio.
      if (loadedContextKeyRef.current) mediaFailuresRef.current = 0;
      return;
    }

    const contextKey = loadedContextKeyRef.current;
    if (playerState.playbackState !== 'error' || !contextKey) return;

    loadedTrackIdRef.current = null;
    loadedSignatureRef.current = null;
    loadedContextKeyRef.current = null;
    retryContextKeyRef.current = contextKey;
    retryAfterUtcMsRef.current = Date.now() + retryBackoffMs(mediaFailuresRef.current);
    mediaFailuresRef.current += 1;
    setPlaybackWarning(null);
    setPlaybackError('Live audio was interrupted. Retrying automatically.');
  }, [playerState.mode, playerState.playbackState]);

  // Prepare the next tracks once the current one is audible. Never while the
  // live track itself is downloading, and not for a paused listener.
  const [soundStarted, setSoundStarted] = useState(false);
  const isDownloadingLive = filler !== null || preparation !== null;
  useEffect(() => {
    if (playerState.playbackState === 'playing' && !isDownloadingLive) setSoundStarted(true);
  }, [playerState.playbackState, isDownloadingLive]);
  const nextResources =
    playerState.mode === 'PLAYLIST'
      ? getUpcomingPlaylistTracks(playerState.playlistQueue, WARM_TRACK_COUNT).flatMap(
          (item) => item.resource ?? [],
        )
      : timeline.upcoming.slice(0, WARM_TRACK_COUNT).flatMap((item) => item.track?.audio ?? []);
  useWarmUpcoming(
    nextResources,
    soundStarted &&
      timeline.dataLoaded &&
      !isDownloadingLive &&
      playerState.playbackState !== 'paused' &&
      playerState.playbackState !== 'error',
  );

  useEffect(() => {
    // Warm the capability check while the WebView is foregrounded so the
    // visibility handoff does not depend on starting a bridge round-trip
    // after Android has already begun suspending page work.
    void isQdnBackgroundAudioSupported();

    const handleVisibilityChange = async () => {
      const transition = ++backgroundTransitionRef.current;

      if (document.hidden) {
        const state = playerStateRef.current;
        const live = timelineLiveRef.current;
        const currentTrack = timelineCurrentTrackRef.current;
        if (
          state.mode !== 'LIVE' ||
          !isPlaybackActive(state.playbackState) ||
          userPausedRef.current ||
          !live ||
          !currentTrack ||
          !(await isQdnBackgroundAudioSupported()) ||
          transition !== backgroundTransitionRef.current ||
          !document.hidden
        ) {
          return;
        }

        engine.pause();
        try {
          await startLiveBackgroundAudio(live, currentTrack, backgroundUpcomingRef.current);
          if (transition !== backgroundTransitionRef.current || !document.hidden) {
            await controlQdnBackgroundAudio('stop').catch(() => undefined);
            if (!document.hidden && !userPausedRef.current) engine.play();
            return;
          }
          backgroundHandoffRef.current = true;
        } catch {
          if (
            transition === backgroundTransitionRef.current &&
            document.hidden &&
            !userPausedRef.current
          ) {
            engine.play();
          }
        }
        return;
      }

      if (!backgroundHandoffRef.current) return;
      backgroundHandoffRef.current = false;
      const status = await getQdnBackgroundAudioStatus().catch(() => null);
      await controlQdnBackgroundAudio('stop').catch(() => undefined);
      if (transition !== backgroundTransitionRef.current || document.hidden) return;

      userPausedRef.current = status?.playWhenReady === false;
      loadedTrackIdRef.current = null;
      loadedSignatureRef.current = null;
      loadedContextKeyRef.current = null;
      resolvingContextKeyRef.current = null;
      resolutionGenerationRef.current += 1;
      resolutionInFlightRef.current = false;
      retryContextKeyRef.current = null;
      retryAfterUtcMsRef.current = 0;
      engine.returnToLive();
      setRetryNonce((value) => value + 1);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [engine]);

  // Stable across renders (B-06): read the current state through the ref.
  const togglePlayPause = useCallback(() => {
    const playerState = playerStateRef.current;
    if (isPlaybackActive(playerState.playbackState)) {
      userPausedRef.current = true;
      engine.pause();
      return;
    }

    userPausedRef.current = false;

    if (playerState.mode === 'LIVE') {
      if (playerState.playbackState === 'error') {
        // The source is unusable; resolve it again now instead of waiting.
        loadedTrackIdRef.current = null;
        loadedSignatureRef.current = null;
        loadedContextKeyRef.current = null;
        retryContextKeyRef.current = null;
        retryAfterUtcMsRef.current = 0;
        setRetryNonce((value) => value + 1);
        return;
      }

      const live = timelineLiveRef.current;
      if (live && loadedTrackIdRef.current === live.trackId) {
        // Resume from the canonical UTC offset at this exact moment instead
        // of the stale paused media time.
        engine.seek(live.offsetMs / 1000);
      }
    }

    engine.play();
  }, [engine]);

  const playPlaylist = useCallback(
    (
      tracks: readonly AudioTrack[],
      options: {
        startIndex?: number;
        autoplay?: boolean;
        shuffle?: boolean;
        loop?: boolean;
      } = {},
    ) => {
      userPausedRef.current = false;
      resolutionGenerationRef.current += 1;
      resolutionInFlightRef.current = false;
      resolvingContextKeyRef.current = null;
      retryContextKeyRef.current = null;
      retryAfterUtcMsRef.current = 0;
      setPlaybackError(null);
      setPlaybackWarning(null);
      setPreparation(null);
      clearFiller();
      engine.enterPlaylistMode(tracks, options);
    },
    [clearFiller, engine],
  );

  const playNext = useCallback(() => {
    engine.playNext();
  }, [engine]);

  const playPrevious = useCallback(() => {
    engine.playPrevious();
  }, [engine]);

  const togglePlaylistShuffle = useCallback(() => {
    engine.togglePlaylistShuffle();
  }, [engine]);

  const togglePlaylistLoop = useCallback(() => {
    engine.togglePlaylistLoop();
  }, [engine]);

  const seek = useCallback((offsetSec: number) => engine.seek(offsetSec), [engine]);

  const returnToLive = useCallback(() => {
    userPausedRef.current = false;
    loadedTrackIdRef.current = null;
    loadedSignatureRef.current = null;
    loadedContextKeyRef.current = null;
    resolvingContextKeyRef.current = null;
    resolutionInFlightRef.current = false;
    retryContextKeyRef.current = null;
    resolutionGenerationRef.current += 1;
    retryAfterUtcMsRef.current = 0;
    setPlaybackError(null);
    setPlaybackWarning(null);
    clearFiller();
    engine.returnToLive();
    setRetryNonce((value) => value + 1);
  }, [clearFiller, engine]);

  const retry = useCallback(() => {
    loadedTrackIdRef.current = null;
    loadedSignatureRef.current = null;
    loadedContextKeyRef.current = null;
    resolvingContextKeyRef.current = null;
    resolutionGenerationRef.current += 1;
    resolutionInFlightRef.current = false;
    retryContextKeyRef.current = null;
    retryAfterUtcMsRef.current = 0;
    setPlaybackError(null);
    setPlaybackWarning(null);
    setRetryNonce((value) => value + 1);
  }, []);

  const setVolume = useCallback((volume: number) => engine.setVolume(volume), [engine]);
  const toggleMute = useCallback(() => engine.toggleMute(), [engine]);
  useMediaSession(playerState, { togglePlayPause, playNext, playPrevious });

  return useMemo(
    () => ({
      timeline,
      playerState,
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
    }),
    [
      timeline,
      playerState,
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
    ],
  );
}
