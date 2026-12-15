/* ============================================================
 * NodeFM Station — Submit Music Page
 *
 * Public listener-facing submission entry point.
 * ============================================================ */

import { useState } from 'react';
import { PageShell } from '../components/PageShell';
import { ConnectAccount } from '../components/ConnectAccount';
import { useAccountRequest, useAuth } from '../app/providers/authContext';
import { SubmitMusicForm } from '../features/listener-submissions/components/SubmitMusicForm';
import { BulkImportWorkspace } from '../features/bulk-import';
import { ErrorState } from '../components/ErrorState';
import { BLOCKED_SENDER_MESSAGE } from '../features/station/blockedSenders';
import { useIsSenderBlocked } from '../features/station/useSenderBlocking';

type SubmitMode = 'single' | 'bulk';

export default function SubmitMusicPage() {
  const [mode, setMode] = useState<SubmitMode>('single');
  const { auth, ownerName } = useAuth();
  const senderBlocked = useIsSenderBlocked();
  useAccountRequest();
  const submitterScope = auth.status === 'authenticated' ? (auth.address ?? auth.name ?? '') : '';

  return (
    <PageShell title="Submit Music">
      <div className="submit-music__mode-switch">
        <button
          className={`button ${mode === 'single' ? 'button--primary' : 'button--secondary'}`}
          type="button"
          onClick={() => setMode('single')}
        >
          Submit One Track
        </button>
        <button
          className={`button ${mode === 'bulk' ? 'button--primary' : 'button--secondary'}`}
          type="button"
          onClick={() => setMode('bulk')}
        >
          Bulk Submit Music
        </button>
      </div>

      {mode === 'single' ? (
        <SubmitMusicForm />
      ) : senderBlocked ? (
        <ErrorState message={BLOCKED_SENDER_MESSAGE} />
      ) : auth.status === 'unauthenticated' || auth.status === 'error' ? (
        <ConnectAccount message="Connect your Qortal account to submit music." />
      ) : (
        <BulkImportWorkspace
          role="listener"
          scope={submitterScope}
          actorName={auth.status === 'authenticated' ? (ownerName ?? auth.name ?? null) : null}
          actorAddress={auth.status === 'authenticated' ? auth.address : null}
        />
      )}
    </PageShell>
  );
}
