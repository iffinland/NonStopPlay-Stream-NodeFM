/* ============================================================
 * NodeFM Station — Live Radio Loading Indicator
 *
 * Small, real-state loading indicator for the listener-facing radio
 * page. It is not a timer and never hides a genuine error/empty state;
 * it only reflects the actual station/timeline/player lifecycle.
 * ============================================================ */

import { usePlayerStateSelector } from '../../../audio';
import { livePreparationLabel, useLiveRadioTimelineState } from '../player';

export function LiveRadioLoadingIndicator() {
  const { timeline, preparation, filler } = useLiveRadioTimelineState();
  const playbackState = usePlayerStateSelector((state) => state.playbackState);

  let label: string | null = null;

  if (timeline.stationLoading) {
    label = 'Connecting to station…';
  } else if (timeline.dataLoading) {
    label = 'Loading live radio…';
  } else if (preparation) {
    label = livePreparationLabel(preparation);
  } else if (filler) {
    label = 'Waiting for the live track…';
  } else if (
    playbackState === 'resolving' ||
    playbackState === 'preparing' ||
    playbackState === 'buffering'
  ) {
    label = 'Preparing live radio…';
  }

  if (!label) {
    return null;
  }

  return (
    <div className="live-radio-loading" role="status">
      <span className="live-radio-loading__spinner" aria-hidden="true" />
      <span>
        {label}
        {filler ? (
          <>
            <br />
            Meanwhile playing: {filler.title}
            {filler.artist ? ` — ${filler.artist}` : ''}
          </>
        ) : null}
      </span>
    </div>
  );
}
