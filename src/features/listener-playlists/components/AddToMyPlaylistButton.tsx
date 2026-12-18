/* ============================================================
 * NodeFM Station — "Add to my playlist"
 *
 * Puts one station track into the listener's playlist draft: an
 * existing playlist or a new one. Nothing is published; the listener
 * publishes the playlist later from its editor.
 * ============================================================ */

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../../../components/Modal';
import { ConnectAccount } from '../../../components/ConnectAccount';
import { useLibrary } from '../../../hooks/useLibrary';
import type { Track } from '../../../types/domain';
import { useListenerPlaylists } from '../useListenerPlaylists';
import {
  draftFromPublishedListenerPlaylist,
  getListenerPlaylistDisplayTitle,
  type ListenerPlaylistDraft,
} from '../services/listenerPlaylistService';

type Props = {
  track: Track;
  /** `icon`: a small icon in a track row; `button`: a normal button. */
  variant?: 'icon' | 'button';
};

export function AddToMyPlaylistButton({ track, variant = 'icon' }: Props) {
  const [open, setOpen] = useState(false);
  const label = `Add ${track.title} to my playlist`;

  return (
    <>
      {variant === 'icon' ? (
        <button
          className="track-icon-button"
          type="button"
          aria-label={label}
          title="Add to my playlist"
          onClick={() => setOpen(true)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M4 6h11M4 11h11M4 16h7M18 13v8m-4-4h8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ) : (
        <button className="button button--secondary" type="button" onClick={() => setOpen(true)}>
          Add to my playlist
        </button>
      )}
      {open && <AddToMyPlaylistDialog track={track} onClose={() => setOpen(false)} />}
    </>
  );
}

type Target = { playlistId: string; title: string; draft?: ListenerPlaylistDraft };

export function AddToMyPlaylistDialog({ track, onClose }: { track: Track; onClose: () => void }) {
  const {
    playlists,
    hasRegisteredName,
    ownerName,
    ownerAddress,
    getDrafts,
    getDraft,
    getPlaylist,
    getLatestVersion,
    createDraft,
    saveDraft,
    addTracks,
  } = useListenerPlaylists();
  const { tracks: libraryTracks } = useLibrary();
  const libraryById = useMemo(
    () => new Map(libraryTracks.map((item) => [item.trackId, item])),
    [libraryTracks],
  );
  const [newTitle, setNewTitle] = useState('');
  const [done, setDone] = useState<{ playlistId: string; title: string; already: boolean } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const targets = useMemo(() => {
    const map = new Map<string, Target>();
    for (const playlist of playlists)
      map.set(playlist.playlistId, { playlistId: playlist.playlistId, title: playlist.title });
    for (const draft of getDrafts())
      map.set(draft.playlistId, {
        playlistId: draft.playlistId,
        title: getListenerPlaylistDisplayTitle(draft),
        draft,
      });
    return [...map.values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [getDrafts, playlists]);

  const entry = {
    trackId: track.trackId,
    durationMs: track.durationMs,
    title: track.title,
    artist: track.artist,
  };

  const addTo = (target: Target) => {
    setError(null);
    try {
      let draft = getDraft(target.playlistId);
      if (!draft) {
        const published = getPlaylist(target.playlistId);
        if (!published || !ownerName || !ownerAddress) throw new Error('Playlist not found.');
        draft = draftFromPublishedListenerPlaylist(
          published,
          getLatestVersion(target.playlistId),
          libraryById,
          { ownerName, ownerAddress },
        );
        saveDraft(draft);
      }
      const already = draft.entries.some(
        (item) => item.kind === 'canonical-track' && item.trackId === track.trackId,
      );
      if (!already) addTracks(draft, [entry]);
      setDone({ playlistId: target.playlistId, title: target.title, already });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The track could not be added.');
    }
  };

  const addToNew = () => {
    setError(null);
    try {
      const title = newTitle.trim();
      const draft = createDraft({ title, description: '', visibility: 'private' });
      addTracks(draft, [entry]);
      setDone({ playlistId: draft.playlistId, title, already: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The playlist could not be created.');
    }
  };

  return (
    <Modal title="Add to my playlist" onClose={onClose}>
      <div className="add-to-playlist">
        <p className="add-to-playlist__track">
          <strong>{track.title}</strong>
          {track.artist ? ` — ${track.artist}` : ''}
        </p>
        {!hasRegisteredName ? (
          <ConnectAccount message="Connect a Qortal account with a registered name to keep your own playlists." />
        ) : done ? (
          <div className="add-to-playlist__done" role="status">
            <p>
              {done.already ? 'Already in ' : 'Added to '}
              <strong>{done.title}</strong>.{' '}
              {done.already ? '' : 'It is saved as a draft until you publish the playlist.'}
            </p>
            <div className="form-actions">
              <button className="button button--secondary" type="button" onClick={onClose}>
                Close
              </button>
              <Link className="button button--primary" to={`/my-playlists/${done.playlistId}`}>
                Open playlist
              </Link>
            </div>
          </div>
        ) : (
          <>
            {targets.length > 0 && (
              <ul className="add-to-playlist__list">
                {targets.map((target) => (
                  <li key={target.playlistId}>
                    <button
                      className="add-to-playlist__target"
                      type="button"
                      onClick={() => addTo(target)}
                    >
                      <span>{target.title}</span>
                      {target.draft && <span className="add-to-playlist__draft">Draft</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="add-to-playlist__new"
              onSubmit={(event) => {
                event.preventDefault();
                if (newTitle.trim()) addToNew();
              }}
            >
              <label className="form-field">
                New playlist
                <input
                  type="text"
                  value={newTitle}
                  placeholder="Playlist title"
                  onChange={(event) => setNewTitle(event.target.value)}
                />
              </label>
              <button className="button button--primary" type="submit" disabled={!newTitle.trim()}>
                Create and add
              </button>
            </form>
          </>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
    </Modal>
  );
}
