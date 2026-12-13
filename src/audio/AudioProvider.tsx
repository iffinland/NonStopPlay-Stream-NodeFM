/* ============================================================
 * NodeFM Station — Audio Provider
 *
 * React context provider for the global audio engine.
 * Placed above route-level pages so playback survives navigation.
 * ============================================================ */

import type { ReactNode } from 'react';
import { getAudioEngine } from './AudioEngine';
import { AudioContext } from './audioContext';

export function AudioProvider({ children }: { children: ReactNode }) {
  // Components subscribe to the state themselves. The engine is never
  // destroyed here: playback goes on across pages.
  const engine = getAudioEngine();

  return <AudioContext.Provider value={engine}>{children}</AudioContext.Provider>;
}
