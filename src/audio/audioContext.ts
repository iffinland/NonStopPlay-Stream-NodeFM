/* ============================================================
 * NodeFM Station — Audio Context & Hooks
 *
 * Audio engine context and consumer hooks.
 * Separated from AudioProvider to satisfy react-refresh
 * single-component-export rule.
 * ============================================================ */

import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import { type AudioEngine } from './AudioEngine';
import type { PlayerState } from './playbackTypes';

export const AudioContext = createContext<AudioEngine | null>(null);

export function useAudioEngine(): AudioEngine {
  const engine = useContext(AudioContext);

  if (!engine) {
    throw new Error('useAudioEngine must be used within an AudioProvider');
  }

  return engine;
}

/**
 * Subscribe to one derived value of the engine state. The component
 * re-renders only when the selected value changes (Object.is), so reading
 * e.g. the current track does not re-render on every progress tick (B-06).
 * The selector must return a stable value for an unchanged state, such as
 * a field of it, not a new object.
 */
export function usePlayerStateSelector<T>(selector: (state: PlayerState) => T): T {
  const engine = useAudioEngine();
  const subscribe = useCallback((callback: () => void) => engine.subscribe(callback), [engine]);

  return useSyncExternalStore(subscribe, () => selector(engine.getState()));
}

export function usePlayerState(): PlayerState {
  const engine = useAudioEngine();

  return useSyncExternalStore<PlayerState>(
    (callback) => engine.subscribe(callback),
    () => engine.getState(),
  );
}
