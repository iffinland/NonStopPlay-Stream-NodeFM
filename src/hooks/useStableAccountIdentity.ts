/* ============================================================
 * NodeFM Station — Stable Account Identity
 *
 * Asking Hub for the account again can pass through a transient
 * `loading` state even when the account stays the same.
 *
 * That transient is not an identity change. Consumers that reset
 * authored state (drafts, in-flight publish UI) on identity change must
 * therefore key that reset off the last *resolved* account identity, not
 * off the momentary absence of one. This hook holds the last resolved
 * identity until auth resolves to a different account, or to no account
 * at all.
 * ============================================================ */

import { useEffect, useState } from 'react';
import type { AuthState } from '../qortium/auth';

export type StableAccountIdentity = {
  address: string;
  name: string;
};

function resolveIdentity(auth: AuthState): StableAccountIdentity | null {
  if (auth.status !== 'authenticated') {
    return null;
  }

  return { address: auth.address, name: auth.name ?? '' };
}

export function useStableAccountIdentity(auth: AuthState): StableAccountIdentity | null {
  const [identity, setIdentity] = useState<StableAccountIdentity | null>(() =>
    resolveIdentity(auth),
  );

  useEffect(() => {
    // A lock-state-only refresh resolves to the held identity again.
    if (auth.status === 'loading') return;

    const next = resolveIdentity(auth);

    setIdentity((current) => {
      if (!next) return null;
      if (current && current.address === next.address && current.name === next.name) {
        return current;
      }

      return next;
    });
  }, [auth]);

  return identity;
}
