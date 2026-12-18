/* ============================================================
 * NodeFM Station — Playlist Cover Field
 *
 * Lets the playlist's publisher choose an optional own cover, or
 * remove it. Saving publishes the image and the playlist record in
 * one Hub approval. Without an own cover the playlist shows a track
 * cover, otherwise the default cover.
 * ============================================================ */

import { useEffect, useRef, useState } from 'react';
import type { Playlist, QdnResourceRef } from '../../../types/domain';
import { readCoverFile } from '../../library/services/coverService';
import { getOwnPlaylistCover, type PlaylistCoverUpload } from '../services/playlistCoverService';
import { PlaylistCoverImage, type PlaylistTrackCoverLookup } from './PlaylistCoverImage';

type PlaylistCoverFieldProps = {
  playlist: Pick<Playlist, 'cover' | 'title'>;
  onSave: (upload: PlaylistCoverUpload | null) => Promise<unknown>;
  trackCover?: QdnResourceRef;
  lookup?: PlaylistTrackCoverLookup;
  /** Why the cover cannot be changed yet; disables the field. */
  disabledReason?: string;
};

export function PlaylistCoverField({
  playlist,
  onSave,
  trackCover,
  lookup,
  disabledReason,
}: PlaylistCoverFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<(PlaylistCoverUpload & { dataUrl: string }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const hasOwnCover = !!getOwnPlaylistCover(playlist);

  const choose = async (file: File) => {
    setError(null);
    setMessage(null);
    try {
      const read = await readCoverFile(file);
      setPending({ file, bytesBase64: read.bytesBase64, dataUrl: read.dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read the cover image.');
    }
  };

  const save = async (upload: PlaylistCoverUpload | null) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await onSave(upload);
      if (!mountedRef.current) return;
      setPending(null);
      setMessage(upload ? 'Cover saved.' : 'Own cover removed.');
    } catch (err) {
      if (mountedRef.current)
        setError(err instanceof Error ? err.message : 'Failed to save the cover.');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  return (
    <div className="playlist-cover-field">
      <div className="playlist-cover-field__preview">
        {pending ? (
          <img className="playlist-cover-field__image" src={pending.dataUrl} alt="New cover" />
        ) : (
          <PlaylistCoverImage
            playlist={playlist}
            trackCover={trackCover}
            lookup={lookup}
            className="playlist-cover-field__image"
            alt={`${playlist.title} cover`}
            placeholder={
              <div className="playlist-cover-field__placeholder" aria-hidden="true">
                <span className="signal-cover__core" />
              </div>
            }
          />
        )}
      </div>
      <div className="playlist-cover-field__body">
        <span className="playlist-cover-field__label">Playlist cover</span>
        <p className="playlist-cover-field__hint">
          {disabledReason ??
            (hasOwnCover
              ? 'This playlist has its own cover.'
              : 'Optional. Without one, the playlist shows a cover from its tracks.')}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void choose(file);
          }}
        />
        <div className="playlist-cover-field__actions">
          {pending ? (
            <>
              <button
                className="button button--primary"
                type="button"
                disabled={saving}
                onClick={() => void save(pending)}
              >
                {saving ? 'Saving…' : 'Save cover'}
              </button>
              <button
                className="button button--secondary"
                type="button"
                disabled={saving}
                onClick={() => setPending(null)}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                className="button button--secondary"
                type="button"
                disabled={saving || !!disabledReason}
                onClick={() => inputRef.current?.click()}
              >
                {hasOwnCover ? 'Change cover' : 'Choose cover'}
              </button>
              {hasOwnCover && (
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={saving || !!disabledReason}
                  onClick={() => void save(null)}
                >
                  {saving ? 'Saving…' : 'Remove own cover'}
                </button>
              )}
            </>
          )}
        </div>
        {error && <p className="form-error">{error}</p>}
        {message && (
          <p className="playlist-cover-field__status" role="status">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
