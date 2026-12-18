import { useCallback, useMemo, useState } from 'react';
import { useAuth } from '../../app/providers/authContext';
import {
  runQdnTransactionChunks,
  type QdnTransactionState,
} from '../../components/qdnTransactionFlow';
import { addBlockedSender, getBlockedAddressSet, removeBlockedSender } from './blockedSenders';
import { useStation } from './stationContext';

/** Whether the connected account is blocked by this station. */
export function useIsSenderBlocked(): boolean {
  const { auth } = useAuth();
  const { station } = useStation();
  const address = auth.status === 'authenticated' ? auth.address : null;
  return useMemo(
    () => (address ? getBlockedAddressSet(station).has(address.trim()) : false),
    [station, address],
  );
}

/** Block and unblock senders: one station configuration publish each. */
export function useSenderBlocking() {
  const { station, canManage, saveStation } = useStation();
  const [transaction, setTransaction] = useState<QdnTransactionState | null>(null);
  const blocked = useMemo(() => station?.blockedSenders ?? [], [station]);
  const blockedSet = useMemo(() => getBlockedAddressSet(station), [station]);

  const isBlocked = useCallback(
    (address: string | null | undefined) => !!address && blockedSet.has(address.trim()),
    [blockedSet],
  );

  const publish = useCallback(
    async (label: string, next: () => ReturnType<typeof addBlockedSender>, done: string) => {
      const state = await runQdnTransactionChunks(
        [{ id: 'station', label }],
        async () => {
          await saveStation({ blockedSenders: next() });
        },
        setTransaction,
      );
      if (state.phase === 'success') {
        setTransaction({ ...state, successMessage: done, retryable: false });
      }
    },
    [saveStation],
  );

  const block = useCallback(
    (sender: { address: string; name?: string }) =>
      publish(
        `Block ${sender.name ?? sender.address}`,
        () => addBlockedSender(blocked, sender, new Date().toISOString()),
        `${sender.name ?? sender.address} is blocked. Their submissions and Likes are ignored.`,
      ),
    [blocked, publish],
  );

  const unblock = useCallback(
    (address: string, name?: string) =>
      publish(
        `Unblock ${name ?? address}`,
        () => removeBlockedSender(blocked, address),
        `${name ?? address} is no longer blocked.`,
      ),
    [blocked, publish],
  );

  return {
    blocked,
    isBlocked,
    canBlock: canManage && !!station,
    busy: transaction?.phase === 'running',
    block,
    unblock,
    transaction,
    closeTransaction: () => setTransaction(null),
  };
}
