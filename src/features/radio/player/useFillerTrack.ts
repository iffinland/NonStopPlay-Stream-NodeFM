/* ============================================================
 * NodeFM Station — useFillerTrack
 *
 * Plays a ready station track while the live track is not playable yet.
 * ============================================================ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { isPlaybackActive, type AudioTrack, type PlayerState } from '../../../audio/playbackTypes';
import type { useAudioEngine } from '../../../audio';
import { getQdnResourceStreamUrl, isQdnResourceReady } from '../../../qortium/qdn';
import type { Track } from '../../../types/domain';
import { resolveTrackCoverUrl } from './resolveTrackPlayback';
import { findFillerTrack } from './fillerTrack';

/** Normal track changes are shorter than this and need no filler. */
export const FILLER_DELAY_MS = 3_000;
const FILLER_SEARCH_INTERVAL_MS = 10_000;

export function useFillerTrack(options: {
  engine: ReturnType<typeof useAudioEngine>;
  getPlayerState: () => PlayerState;
  /** True while the listener wants live sound and the live track is not loaded. */
  isWaitingForLive: () => boolean;
  getTracks: () => { all: readonly Track[]; liveTrackId: string | null; upcoming: string[] };
  /** Called just before the filler replaces the loaded source. */
  onStart: () => void;
}): { filler: AudioTrack | null; clearFiller: () => void } {
  const [filler, setFiller] = useState<AudioTrack | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const clearFiller = useCallback(() => setFiller(null), []);

  useEffect(() => {
    let disposed = false;
    let searching = false;
    let waitingSinceMs: number | null = null;
    let nextSearchMs = 0;
    const used = new Set<string>();

    // Paused also covers a browser that refused to start sound by itself.
    const needsFiller = () => {
      const { playbackState } = optionsRef.current.getPlayerState();
      return (
        !disposed &&
        optionsRef.current.isWaitingForLive() &&
        !isPlaybackActive(playbackState) &&
        playbackState !== 'paused'
      );
    };

    const start = async () => {
      const { all, liveTrackId, upcoming } = optionsRef.current.getTracks();
      const exclude = new Set(used);
      if (liveTrackId) exclude.add(liveTrackId);

      const track = await findFillerTrack(all, {
        exclude,
        avoid: new Set(upcoming),
        isReady: (candidate) => isQdnResourceReady(candidate.audio),
        isCancelled: () => !needsFiller(),
      });
      if (!track) return;

      const url = await getQdnResourceStreamUrl(track.audio);
      if (!needsFiller()) return;

      used.add(track.trackId);
      const audioTrack: AudioTrack = {
        url,
        trackId: track.trackId,
        title: track.title,
        artist: track.artist,
        durationMs: track.durationMs,
      };
      optionsRef.current.onStart();
      setFiller(audioTrack);
      const { engine } = optionsRef.current;
      engine.load(audioTrack, 0);
      engine.play();
      void resolveTrackCoverUrl(track).then((coverUrl) => {
        if (coverUrl) engine.updateTrackCover(track.trackId, coverUrl);
      });
      nextSearchMs = 0;
    };

    const timer = window.setInterval(() => {
      if (!optionsRef.current.isWaitingForLive()) {
        waitingSinceMs = null;
        used.clear();
        return;
      }
      if (searching || !needsFiller()) return;

      const now = Date.now();
      waitingSinceMs ??= now;
      if (now - waitingSinceMs < FILLER_DELAY_MS || now < nextSearchMs) return;

      searching = true;
      nextSearchMs = now + FILLER_SEARCH_INTERVAL_MS;
      void start()
        .catch(() => undefined)
        .finally(() => {
          searching = false;
        });
    }, 1_000);

    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, []);

  return { filler, clearFiller };
}
