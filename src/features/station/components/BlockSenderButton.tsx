import { useState } from 'react';
import { Modal } from '../../../components/Modal';
import { QdnTransactionFlow } from '../../../components/QdnTransactionFlow';
import { useSenderBlocking } from '../useSenderBlocking';

type Props = {
  sender: { address: string; name?: string };
};

/** "Block sender" on a submission: a confirmation, then one station publish. */
export function BlockSenderButton({ sender }: Props) {
  const { canBlock, isBlocked, block, busy, transaction, closeTransaction } = useSenderBlocking();
  const [open, setOpen] = useState(false);
  const label = sender.name ?? sender.address;

  if (!canBlock || !sender.address) return null;

  const close = () => {
    if (busy) return;
    closeTransaction();
    setOpen(false);
  };

  return (
    <>
      <button
        className="button button--secondary button--danger-text"
        type="button"
        onClick={() => setOpen(true)}
        disabled={isBlocked(sender.address)}
      >
        {isBlocked(sender.address) ? 'Blocked' : 'Block sender'}
      </button>
      {open ? (
        <Modal title="Block sender" onClose={close} busy={busy}>
          {transaction ? (
            <QdnTransactionFlow
              title="Block sender"
              state={transaction}
              standalone={false}
              onClose={close}
            />
          ) : (
            <div className="block-sender">
              <p>
                Block <strong>{label}</strong>?
              </p>
              <p>
                The station ignores this account&apos;s pending and future track and playlist
                submissions and its Likes. Tracks already in the library stay. The account sees that
                the station does not accept its submissions.
              </p>
              <p className="form-field__hint">
                Blocked by wallet address: {sender.address}. Unblock in Station Settings.
              </p>
              <div className="form-actions">
                <button className="button button--secondary" type="button" onClick={close}>
                  Cancel
                </button>
                <button
                  className="button button--primary"
                  type="button"
                  onClick={() => void block(sender)}
                >
                  Block
                </button>
              </div>
            </div>
          )}
        </Modal>
      ) : null}
    </>
  );
}
