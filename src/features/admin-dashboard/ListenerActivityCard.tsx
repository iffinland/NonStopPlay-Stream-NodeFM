/* ============================================================
 * NodeFM Station — Dashboard card: listener activity
 * ============================================================ */

import { useEffect, useMemo, useState } from 'react';
import { Spinner } from '../../components/Spinner';
import { getLikeRecords, getTrackLikeAggregate, useLikes } from '../likes';
import type { ListenerSubmissionReview } from '../listener-submissions/services/submissionStore';
import { searchAllQdnResources } from '../../qortium/searchAll';
import type { QdnResourceInfo } from '../../qortium/qdn';
import {
  LISTENER_PLAYLIST_IDENTIFIER_PREFIX,
  LISTENER_PLAYLIST_QDN_SERVICE,
} from '../listener-playlists/services/listenerPlaylistService';
import type { Track } from '../../types/domain';
import {
  likeActivityMarks,
  playlistActivityMarks,
  submissionActivityMarks,
  summarizeListenerActivity,
} from './listenerActivity';

const NO_TRACK_IDS: string[] = [];
const TOP_LIKED = 5;

type Props = {
  nowUtcMs: number;
  reviews: readonly ListenerSubmissionReview[];
  submissionsLoaded: boolean;
  libraryTracks: readonly Track[];
  /** Station team names; their own activity is not counted. */
  teamNames: readonly string[];
};

export function ListenerActivityCard({
  nowUtcMs,
  reviews,
  submissionsLoaded,
  libraryTracks,
  teamNames,
}: Props) {
  const likes = useLikes(NO_TRACK_IDS);
  const [playlists, setPlaylists] = useState<QdnResourceInfo[] | null>(null);
  const [playlistsError, setPlaylistsError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    searchAllQdnResources({
      service: LISTENER_PLAYLIST_QDN_SERVICE,
      query: LISTENER_PLAYLIST_IDENTIFIER_PREFIX,
      prefix: true,
      mode: 'ALL',
    })
      .then(({ results }) => {
        if (!cancelled) setPlaylists(results);
      })
      .catch(() => {
        if (!cancelled) {
          setPlaylists([]);
          setPlaylistsError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const ready = likes.loaded && submissionsLoaded && playlists !== null;

  // Recomputed when Likes change (`likedTrackIds` follows the store).
  const counts = useMemo(() => {
    if (!ready) return null;
    const midnight = new Date(nowUtcMs);
    midnight.setHours(0, 0, 0, 0);
    return summarizeListenerActivity(
      [
        ...likeActivityMarks(getLikeRecords()),
        ...submissionActivityMarks(reviews),
        ...playlistActivityMarks(playlists ?? []),
      ],
      nowUtcMs,
      midnight.getTime(),
      teamNames,
    );
    // nowUtcMs changes every second; an hourly bucket is enough here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, reviews, playlists, teamNames, likes.likedTrackIds, Math.floor(nowUtcMs / 3_600_000)]);

  const topLiked = useMemo(() => {
    if (!likes.loaded) return [];
    const records = getLikeRecords();
    return libraryTracks
      .map((track) => ({ track, count: getTrackLikeAggregate(track.trackId, records).count }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || a.track.title.localeCompare(b.track.title))
      .slice(0, TOP_LIKED);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [likes.loaded, likes.likedTrackIds, libraryTracks]);

  return (
    <div className="admin-dashboard__card listener-activity">
      <h3>Active listeners</h3>
      {!counts ? (
        <p className="admin-dashboard__value">
          <Spinner />
        </p>
      ) : (
        <>
          <p className="admin-dashboard__value">{counts.week}</p>
          <p className="admin-dashboard__hint">accounts active in the last 7 days</p>
          <dl className="listener-activity__counts">
            <div>
              <dt>Today</dt>
              <dd>{counts.today}</dd>
            </div>
            <div>
              <dt>30 days</dt>
              <dd>{counts.month}</dd>
            </div>
            <div>
              <dt>All time</dt>
              <dd>{counts.allTime}</dd>
            </div>
          </dl>
          <p className="admin-dashboard__hint">
            Last 30 days: {counts.monthByKind.like} liked, {counts.monthByKind.submission} submitted
            music, {counts.monthByKind.playlist} made playlists.
          </p>
          {topLiked.length > 0 && (
            <div className="listener-activity__top">
              <h4>Most liked</h4>
              <ol>
                {topLiked.map(({ track, count }) => (
                  <li key={track.trackId}>
                    <span>
                      {track.title}
                      {track.artist ? ` — ${track.artist}` : ''}
                    </span>
                    <span className="listener-activity__likes">♥ {count}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <p className="listener-activity__note">
            Counts accounts that liked, submitted music or made a playlist. Listening alone leaves
            no trace on Qortal, so silent listeners are not counted.
            {(likes.incomplete || playlistsError) && ' Some records could not be loaded.'}
          </p>
        </>
      )}
    </div>
  );
}
