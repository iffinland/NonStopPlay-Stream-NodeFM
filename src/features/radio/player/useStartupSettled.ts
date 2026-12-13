/* ============================================================
 * NodeFM Station — useStartupSettled
 *
 * True once the radio no longer needs the connection to start, so
 * secondary data (Likes) can load without delaying the first sound.
 * ============================================================ */

import { useEffect, useState } from 'react';
import { usePlayerStateSelector } from '../../../audio';
import { useLiveRadioTimelineState } from './radioPlayerContext';

/** Without sound, for example when the browser blocks autoplay. */
const SILENT_DELAY_MS = 20_000;
/** While the station or the live track is still loading. */
const LOADING_DELAY_MS = 60_000;

export function useStartupSettled(): boolean {
  const { timeline, preparation, filler } = useLiveRadioTimelineState();
  const playing = usePlayerStateSelector((state) => state.playbackState === 'playing');
  const loading = !timeline.dataLoaded || preparation !== null || filler !== null;
  const started = playing && !loading;
  const [settled, setSettled] = useState(started);

  useEffect(() => {
    if (settled) return;
    if (started) {
      setSettled(true);
      return;
    }
    const timer = window.setTimeout(
      () => setSettled(true),
      loading ? LOADING_DELAY_MS : SILENT_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [settled, started, loading]);

  return settled;
}
