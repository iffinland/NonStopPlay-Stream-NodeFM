/* ============================================================
 * NodeFM Station — Delete Playlist (button + confirmation)
 *
 * Used for station playlists (Admin) and for a listener's own
 * playlists. The caller decides what deleting means.
 * ============================================================ */

import { useState, type ReactNode } from 'react';
import { Modal } from '../../../components/Modal';
import { Spinner } from '../../../components/Spinner';

type Props = {
  playlistTitle: string;
  /** What happens, in a sentence or two, shown in the confirmation. */
  explanation: ReactNode;
  /** Shown on the button; "Delete" by default. */
  label?: string;
  onDelete: () => Promise<void>;
  onDeleted?: () => void;
  disabled?: boolean;
};

export function DeletePlaylistButton({
  playlistTitle,
  explanation,
  label = 'Delete',
  onDelete,
  onDeleted,
  disabled = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setError(null);
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
      setOpen(false);
      onDeleted?.();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The playlist could not be deleted.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        className="button button--secondary button--danger-text"
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
      >
        {label}
      </button>
      {open && (
        <Modal title="Delete playlist" onClose={close} busy={busy}>
          <div className="delete-playlist">
            <p>
              Delete <strong>{playlistTitle}</strong>?
            </p>
            <div className="delete-playlist__explanation">{explanation}</div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button
                className="button button--secondary"
                type="button"
                onClick={close}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                className="button button--primary button--danger"
                type="button"
                onClick={() => void confirm()}
                disabled={busy}
              >
                {busy ? (
                  <>
                    <Spinner /> Deleting
                  </>
                ) : (
                  'Delete playlist'
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
