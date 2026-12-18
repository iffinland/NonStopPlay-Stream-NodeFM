import { QdnTransactionFlow } from '../../../components/QdnTransactionFlow';
import { useSenderBlocking } from '../useSenderBlocking';

/** Station Settings: the blocked accounts, each with Unblock. */
export function BlockedSendersPanel() {
  const { blocked, canBlock, unblock, busy, transaction, closeTransaction } = useSenderBlocking();

  return (
    <section className="blocked-senders">
      <h2>Blocked Senders</h2>
      <p className="blocked-senders__hint">
        The station ignores track and playlist submissions and Likes from these accounts. Block a
        sender from a pending submission under Library → Listener Uploads or Playlist Submissions.
      </p>
      {blocked.length === 0 ? (
        <p className="blocked-senders__empty">No blocked senders.</p>
      ) : (
        <ul className="blocked-senders__list">
          {blocked.map((sender) => (
            <li key={sender.address}>
              <div className="blocked-senders__who">
                <strong>{sender.name ?? sender.address}</strong>
                <span>
                  {sender.name ? `${sender.address} · ` : ''}
                  blocked {new Date(sender.blockedAt).toLocaleDateString()}
                </span>
              </div>
              {canBlock ? (
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void unblock(sender.address, sender.name)}
                >
                  Unblock
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {transaction ? (
        <QdnTransactionFlow
          title="Blocked senders"
          state={transaction}
          onClose={() => {
            if (!busy) closeTransaction();
          }}
        />
      ) : null}
    </section>
  );
}
