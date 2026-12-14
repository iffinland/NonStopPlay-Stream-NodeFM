/* ============================================================
 * NodeFM Station — Remove Track Dialog (Admin)
 *
 * Shows where the track is used before anything is sent to Hub.
 * ============================================================ */

import { useMemo } from 'react';
import { Modal } from '../../../components/Modal';
import { Spinner } from '../../../components/Spinner';
import { usePlaylists } from '../../../hooks/usePlaylists';
import { useStation } from '../../station';
import { useScheduler } from '../../scheduling/hooks/useScheduler';
import { useRequestShow } from '../../dynamic-programs/request-show/useRequestShow';
import { getNowUtcMs } from '../../radio/timeline';
import type { Track } from '../../../types/domain';
import { findTrackUsage } from '../services/trackUsage';

type RemoveTrackDialogProps = {
  track: Pick<Track, 'trackId' | 'title'>;
  onConfirm: () => void;
  onClose: () => void;
};

export function RemoveTrackDialog({ track, onConfirm, onClose }: RemoveTrackDialogProps) {
  const { station } = useStation();
  const playlists = usePlaylists();
  const schedule = useScheduler();
  const requestShow = useRequestShow();
  const sources = [playlists, schedule, requestShow];
  const checking = sources.some((source) => !source.loaded && !source.error);
  const uncertain =
    !checking &&
    (sources.some((source) => !source.loaded) || playlists.incomplete || schedule.incomplete);

  const usage = useMemo(
    () =>
      findTrackUsage({
        trackId: track.trackId,
        station,
        playlists: playlists.playlists,
        getVersions: playlists.getVersions,
        scheduleEvents: schedule.events,
        occurrences: requestShow.occurrences,
        nowUtcMs: getNowUtcMs(),
      }),
    [
      track.trackId,
      station,
      playlists.playlists,
      playlists.getVersions,
      schedule.events,
      requestShow.occurrences,
    ],
  );

  return (
    <Modal title={`Remove "${track.title}"?`} onClose={onClose}>
      {checking ? (
        <p role="status">
          <Spinner /> Checking where this track is used…
        </p>
      ) : (
        <>
          {usage.length > 0 ? (
            <>
              <p>This track is still used here:</p>
              <ul>
                {usage.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>
                After removal the radio plays another track in its place. To avoid that, first
                publish a playlist version without it and put that version on air.
              </p>
            </>
          ) : (
            !uncertain && <p>No playlist or upcoming program uses this track.</p>
          )}
          {uncertain && (
            <p className="form-error">
              Some station data could not be read, so the track may be used in places not listed
              here.
            </p>
          )}
          <p className="form-hint">The audio file stays on QDN.</p>
        </>
      )}
      <div className="form-actions">
        <button className="button button--secondary" type="button" onClick={onClose}>
          Keep Track
        </button>
        <button
          className="button button--primary"
          type="button"
          onClick={onConfirm}
          disabled={checking}
        >
          {usage.length > 0 || uncertain ? 'Remove Anyway' : 'Remove Track'}
        </button>
      </div>
    </Modal>
  );
}
