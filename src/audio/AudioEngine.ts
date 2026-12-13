/* ============================================================
 * NodeFM Station — Audio Engine
 *
 * Global audio playback engine.
 * Only one instance should exist in the app.
 * It does NOT decide what is scheduled — that is the
 * RadioTimelineEngine's responsibility (Phase 3).
 *
 * Phase 1: skeleton with core playback mechanics only.
 * ============================================================ */

import {
  isPlaybackActive,
  type AudioTrack,
  type PlaybackState,
  type PlayerMode,
  type PlayerState,
  type PlaylistQueueState,
} from './playbackTypes';
import {
  advancePlaylistQueue,
  createPlaylistQueueState,
  getCurrentPlaylistTrack,
  previousPlaylistQueue,
  setPlaylistQueueLoop,
  setPlaylistQueueShuffle,
} from './playlistQueue';
import { readStoredVolume, storeVolume } from './storedVolume';

type PlayerListener = (state: PlayerState) => void;

const DEFAULT_VOLUME = 0.8;

/** Failed playlist tracks in a row before playback stops with an error. */
const MAX_PLAYLIST_FAILURES = 5;

export class AudioEngine {
  private audio: HTMLAudioElement | null = null;
  private playlistFailures = 0;
  private pendingSeekSec: number | null = null;
  // For live tracks: when the pending offset was correct, so the seek can
  // include the time spent loading.
  private pendingSeekClockMs: number | null = null;
  private lastTimeUpdateAt = 0;
  // Bumped whenever the media source changes. A play() promise rejected
  // after its source was replaced belongs to an older generation (C-01).
  private loadGeneration = 0;
  private state: PlayerState;
  private listeners = new Set<PlayerListener>();

  constructor() {
    this.state = {
      mode: 'LIVE',
      playbackState: 'idle',
      currentTrack: null,
      currentOffsetSec: 0,
      volume: readStoredVolume() ?? DEFAULT_VOLUME,
      muted: false,
      error: null,
      playlistQueue: null,
    };
  }

  // ── Initialization ──────────────────────────────────────────────

  private ensureAudio(): HTMLAudioElement {
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.volume = this.state.muted ? 0 : this.state.volume;
      this.audio.preload = 'auto';

      // `play` only means playback was requested. `playing` is the event for
      // audible output; until then the listener sees a buffering state.
      this.audio.addEventListener('play', () => {
        if (this.state.playbackState !== 'playing') {
          this.updatePlaybackState('buffering');
        }
      });
      this.audio.addEventListener('playing', () => {
        this.playlistFailures = 0;
        this.updatePlaybackState('playing');
      });
      this.audio.addEventListener('pause', () => {
        // Only set paused if not caused by a load/error
        if (this.state.playbackState !== 'error' && this.state.playbackState !== 'idle') {
          this.updatePlaybackState('paused');
        }
      });
      this.audio.addEventListener('waiting', () => {
        // `buffering` still counts as active playback for the Play/Pause
        // controls (isPlaybackActive). `playing` follows when data arrives.
        // A user-visible `paused` or failed state is kept.
        if (this.state.playbackState !== 'paused' && this.state.playbackState !== 'error') {
          this.updatePlaybackState('buffering');
        }
      });
      this.audio.addEventListener('canplay', () => {
        // `canplay` can fire again after a seek while the media element is
        // already active. Do not downgrade active playback (or `paused`) to
        // `ready`; that would desync the UI from the actual media element.
        if (!isPlaybackActive(this.state.playbackState) && this.state.playbackState !== 'paused') {
          this.updatePlaybackState('ready');
        }
      });
      this.audio.addEventListener('loadedmetadata', () => this.applyPendingSeek());
      this.audio.addEventListener('canplay', () => this.applyPendingSeek());
      this.audio.addEventListener('timeupdate', () => {
        const now = Date.now();
        if (now - this.lastTimeUpdateAt < 250) {
          return;
        }

        this.lastTimeUpdateAt = now;
        const currentTime = this.audio?.currentTime ?? 0;
        this.state = { ...this.state, currentOffsetSec: currentTime };
        this.notify();
      });
      this.audio.addEventListener('error', () => {
        // Clearing the source in returnToLive() can also emit `error`.
        if (!this.state.currentTrack) return;
        if (this.skipFailedPlaylistTrack()) return;
        this.notifyError('Audio playback error.');
      });
      this.audio.addEventListener('ended', () => {
        this.handleTrackEnded();
      });
    }

    return this.audio;
  }

  // ── State Management ────────────────────────────────────────────

  private updatePlaybackState(playbackState: PlaybackState): void {
    this.state = { ...this.state, playbackState, error: null };
    this.notify();
  }

  private notifyError(message: string): void {
    this.state = { ...this.state, playbackState: 'error', error: message };
    this.notify();
  }

  /**
   * Continue with the next playlist track after a failed one. Stops after a
   * few failures in a row (the node is probably offline) or at the end.
   */
  private skipFailedPlaylistTrack(): boolean {
    const queue = this.state.playlistQueue;
    if (this.state.mode !== 'PLAYLIST' || !queue) return false;

    this.playlistFailures += 1;
    if (this.playlistFailures >= Math.min(queue.order.length, MAX_PLAYLIST_FAILURES)) return false;

    const transition = advancePlaylistQueue(queue);
    if (transition.ended) return false;

    this.state = { ...this.state, playlistQueue: transition.queue };
    this.loadPlaylistTrack();
    this.play();
    return true;
  }

  private handleTrackEnded(): void {
    if (this.state.mode !== 'PLAYLIST' || !this.state.playlistQueue) {
      this.updatePlaybackState('ready');
      return;
    }

    const transition = advancePlaylistQueue(this.state.playlistQueue);
    this.state = {
      ...this.state,
      playlistQueue: transition.queue,
    };

    if (transition.ended) {
      this.pause();
      this.seek(0);
      this.state = {
        ...this.state,
        playbackState: 'paused',
        currentOffsetSec: 0,
        error: null,
      };
      this.notify();
      return;
    }

    this.notify();
    this.loadPlaylistTrack();
    this.play();
  }

  private loadPlaylistTrack(): void {
    const track = getCurrentPlaylistTrack(this.state.playlistQueue);
    if (!track) {
      return;
    }

    const audio = this.ensureAudio();
    this.pendingSeekSec = 0;
    this.pendingSeekClockMs = null;
    this.state = {
      ...this.state,
      currentTrack: track,
      playbackState: 'resolving',
      currentOffsetSec: 0,
      error: null,
    };
    this.notify();

    this.loadGeneration += 1;
    audio.src = track.url;
    audio.load();
  }

  private applyPendingSeek(): void {
    if (this.pendingSeekSec === null) {
      return;
    }

    const elapsedSec =
      this.pendingSeekClockMs === null
        ? 0
        : Math.max(0, Date.now() - this.pendingSeekClockMs) / 1000;
    if (this.seek(this.pendingSeekSec + elapsedSec)) {
      this.pendingSeekSec = null;
      this.pendingSeekClockMs = null;
    }
  }

  private notify(): void {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {
        // Guard against listener errors
      }
    });
  }

  // ── Public API ──────────────────────────────────────────────────

  getMode(): PlayerMode {
    return this.state.mode;
  }

  getState(): PlayerState {
    return this.state;
  }

  subscribe(listener: PlayerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Load a track and prepare for playback. With `followClock`, the start
   * offset keeps moving with real time until the source can be seeked.
   */
  load(track: AudioTrack, offsetSec?: number, options: { followClock?: boolean } = {}): void {
    const audio = this.ensureAudio();
    this.pendingSeekClockMs = options.followClock ? Date.now() : null;
    this.pendingSeekSec =
      typeof offsetSec === 'number' && Number.isFinite(offsetSec) && offsetSec >= 0
        ? offsetSec
        : null;
    this.state = {
      ...this.state,
      currentTrack: track,
      playbackState: 'resolving',
      currentOffsetSec: this.pendingSeekSec ?? 0,
      error: null,
    };
    this.notify();

    this.loadGeneration += 1;
    audio.src = track.url;
    audio.load();
  }

  /** Update cover art after audio has started loading; ignores stale track changes. */
  updateTrackCover(trackId: string, coverUrl: string): void {
    if (!this.state.currentTrack || this.state.currentTrack.trackId !== trackId) {
      return;
    }

    this.state = {
      ...this.state,
      currentTrack: { ...this.state.currentTrack, coverUrl },
    };
    this.notify();
  }

  play(): void {
    if (this.state.mode === 'PLAYLIST' && !this.state.currentTrack && this.state.playlistQueue) {
      this.loadPlaylistTrack();
    }

    const audio = this.ensureAudio();
    const generation = this.loadGeneration;
    audio.play().catch((error) => {
      // A newer load() replaced the source while this play() was pending:
      // its rejection says nothing about the current track (C-01).
      if (generation !== this.loadGeneration) {
        return;
      }

      // Browser autoplay policy — surface gracefully
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        this.updatePlaybackState('paused');
      } else if (error instanceof DOMException && error.name === 'AbortError') {
        // play() interrupted by pause() or a new load request; the media
        // element's own events report the resulting state.
        return;
      } else {
        this.notifyError(error instanceof Error ? error.message : 'Playback failed.');
      }
    });
  }

  pause(): void {
    this.audio?.pause();
  }

  togglePlayPause(): void {
    if (isPlaybackActive(this.state.playbackState)) {
      this.pause();
    } else {
      this.play();
    }
  }

  seek(offsetSec: number): boolean {
    if (!this.audio) {
      return false;
    }

    const clamped = Math.max(0, offsetSec);

    try {
      this.audio.currentTime = clamped;
    } catch {
      // The media element is not seekable yet. The pending-seek path
      // will retry once metadata is available.
      return false;
    }

    this.state = { ...this.state, currentOffsetSec: clamped };
    this.notify();
    return true;
  }

  getCurrentTime(): number {
    return this.audio?.currentTime ?? 0;
  }

  /** True when the media element has data and no seek is running. */
  isSettled(): boolean {
    return !!this.audio && !this.audio.seeking && this.audio.readyState >= 3;
  }

  /** True when `offsetSec` can be played without a new download. */
  isBuffered(offsetSec: number): boolean {
    const ranges = this.audio?.buffered;
    if (!ranges) return false;
    for (let index = 0; index < ranges.length; index += 1) {
      if (offsetSec >= ranges.start(index) && offsetSec + 1 <= ranges.end(index)) return true;
    }
    return false;
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.state = { ...this.state, volume: clamped, muted: clamped === 0 };
    if (this.audio) {
      this.audio.volume = this.state.muted ? 0 : clamped;
    }
    storeVolume(clamped);
    this.notify();
  }

  toggleMute(): void {
    const muted = !this.state.muted;
    this.state = { ...this.state, muted };
    if (this.audio) {
      this.audio.volume = muted ? 0 : this.state.volume;
    }
    this.notify();
  }

  getPlaylistQueue(): PlaylistQueueState | null {
    return this.state.playlistQueue;
  }

  enterPlaylistMode(
    tracks: readonly AudioTrack[],
    options: {
      startIndex?: number;
      autoplay?: boolean;
      shuffle?: boolean;
      loop?: boolean;
    } = {},
  ): void {
    if (tracks.length === 0) {
      return;
    }

    this.playlistFailures = 0;
    const queue = createPlaylistQueueState(tracks, {
      startIndex: options.startIndex ?? 0,
      shuffle: options.shuffle ?? false,
      loop: options.loop ?? false,
    });

    if (this.audio) {
      this.audio.pause();
    }

    this.pendingSeekSec = null;
    this.pendingSeekClockMs = null;
    this.state = {
      ...this.state,
      mode: 'PLAYLIST',
      playlistQueue: queue,
      currentTrack: null,
      currentOffsetSec: 0,
      playbackState: 'idle',
      error: null,
    };
    this.notify();

    this.loadPlaylistTrack();

    if (options.autoplay !== false) {
      this.play();
    }
  }

  playNext(): void {
    if (this.state.mode !== 'PLAYLIST' || !this.state.playlistQueue) {
      return;
    }

    const transition = advancePlaylistQueue(this.state.playlistQueue);
    this.state = {
      ...this.state,
      playlistQueue: transition.queue,
    };

    if (transition.ended) {
      this.pause();
      this.seek(0);
      this.state = {
        ...this.state,
        playbackState: 'paused',
        currentOffsetSec: 0,
        error: null,
      };
      this.notify();
      return;
    }

    this.notify();
    this.loadPlaylistTrack();
    this.play();
  }

  playPrevious(): void {
    if (this.state.mode !== 'PLAYLIST' || !this.state.playlistQueue) {
      return;
    }

    const transition = previousPlaylistQueue(this.state.playlistQueue);
    this.state = {
      ...this.state,
      playlistQueue: transition.queue,
    };
    this.notify();
    this.loadPlaylistTrack();
    this.play();
  }

  togglePlaylistShuffle(): void {
    if (!this.state.playlistQueue) {
      return;
    }

    this.state = {
      ...this.state,
      playlistQueue: setPlaylistQueueShuffle(
        this.state.playlistQueue,
        !this.state.playlistQueue.shuffleEnabled,
      ),
    };
    this.notify();
  }

  togglePlaylistLoop(): void {
    if (!this.state.playlistQueue) {
      return;
    }

    this.state = {
      ...this.state,
      playlistQueue: setPlaylistQueueLoop(
        this.state.playlistQueue,
        !this.state.playlistQueue.loopEnabled,
      ),
    };
    this.notify();
  }

  /** Reset to LIVE mode — the caller must recalculate the live position. */
  returnToLive(): void {
    this.loadGeneration += 1;
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio.load();
    }

    this.pendingSeekSec = null;
    this.pendingSeekClockMs = null;
    this.state = {
      ...this.state,
      mode: 'LIVE',
      playbackState: 'idle',
      currentTrack: null,
      currentOffsetSec: 0,
      error: null,
      playlistQueue: null,
    };
    this.notify();
  }

  destroy(): void {
    this.loadGeneration += 1;
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio.load();
      this.audio = null;
    }
    this.pendingSeekSec = null;
    this.pendingSeekClockMs = null;
    this.lastTimeUpdateAt = 0;
    this.listeners.clear();
    this.state = {
      mode: 'LIVE',
      playbackState: 'idle',
      currentTrack: null,
      currentOffsetSec: 0,
      volume: this.state.volume,
      muted: false,
      error: null,
      playlistQueue: null,
    };
  }
}

/** Singleton audio engine instance. Create once at app root. */
let engineInstance: AudioEngine | null = null;

export function getAudioEngine(): AudioEngine {
  if (!engineInstance) {
    engineInstance = new AudioEngine();
  }

  return engineInstance;
}

export function createAudioEngine(): AudioEngine {
  if (engineInstance) {
    engineInstance.destroy();
  }

  engineInstance = new AudioEngine();
  return engineInstance;
}
