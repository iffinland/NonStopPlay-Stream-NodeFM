/* ============================================================
 * NodeFM Station — Auth Provider
 *
 * React context for authentication state.
 * Uses Qortal Hub authentication and its remembered permission and provides user identity.
 * Station ownership/admin authorization lives in StationProvider.
 * ============================================================ */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  resolveAuth,
  refreshAuth,
  listenForAccountChanges,
  type AuthState,
} from '../../qortium/auth';
import { AuthContext } from './authContext';

// ── Provider ──────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({ status: 'unauthenticated' });
  const authEpochRef = useRef(0);
  const pendingRef = useRef<Promise<AuthState> | null>(null);
  const connectedRef = useRef(false);
  const askedRef = useRef(false);

  const loadAuth = useCallback((background = false) => {
    askedRef.current = true;
    const epoch = ++authEpochRef.current;
    if (!pendingRef.current) {
      refreshAuth(background);
      pendingRef.current = resolveAuth();
    }
    const pending = pendingRef.current;
    // Focus/visibility also fires when a file picker or Hub approval closes.
    // Keep an established session mounted while checking it; signed writes
    // independently verify the live account before dispatch.
    if (!connectedRef.current) setAuth({ status: 'loading' });
    pending
      .then((state) => {
        if (authEpochRef.current === epoch) {
          connectedRef.current = state.status === 'authenticated';
          setAuth((previous) =>
            previous.status === 'authenticated' &&
            state.status === 'authenticated' &&
            previous.address === state.address &&
            (background ||
              (previous.name === state.name &&
                JSON.stringify(previous.names) === JSON.stringify(state.names)))
              ? previous
              : state,
          );
        }
      })
      .finally(() => {
        if (pendingRef.current === pending) pendingRef.current = null;
      });
  }, []);

  const refresh = useCallback(() => loadAuth(), [loadAuth]);

  const requestAccount = useCallback(() => {
    if (!askedRef.current) loadAuth();
  }, [loadAuth]);

  const disconnect = useCallback(() => {
    authEpochRef.current += 1;
    pendingRef.current = null;
    connectedRef.current = false;
    askedRef.current = true;
    refreshAuth();
    setAuth({ status: 'unauthenticated' });
  }, []);

  useEffect(() => {
    // Listening needs no account, so nothing is asked on opening: a first-time
    // listener must not meet a Hub permission dialog before the music. When an
    // account is needed, GET_USER_ACCOUNT lets Hub apply its remembered "always
    // authenticate" permission. Never persist an address as proof of identity.
    return listenForAccountChanges(() => {
      // Returning from Hub's own approval dialog must not cancel that dialog
      // or start another one. Declined/explicitly disconnected guests stay guests.
      if (connectedRef.current && !pendingRef.current) loadAuth(true);
    });
  }, [loadAuth]);

  const ownerName = auth.status === 'authenticated' ? (auth.name ?? null) : null;
  const value = useMemo(
    () => ({ auth, ownerName, refresh, requestAccount, disconnect }),
    [auth, ownerName, refresh, requestAccount, disconnect],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
