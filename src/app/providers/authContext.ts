/* ============================================================
 * NodeFM Station — Auth Context & Hook
 *
 * Auth context and consumer hook.
 * Separated from AuthProvider to satisfy react-refresh
 * single-component-export rule.
 * ============================================================ */

import { createContext, useContext, useLayoutEffect } from 'react';
import type { AuthState } from '../../qortium/auth';

export type AuthContextValue = {
  auth: AuthState;
  /**
   * The authenticated account's registered Qortal name (primary name), if
   * any. This is the acting listener/owner identity, not the canonical
   * NodeFM station publisher. Station-owned writes derive their publisher
   * from the Station config instead.
   */
  ownerName: string | null;
  /** Ask Hub for the account (again). For a button the person pressed. */
  refresh: () => void;
  /** Ask at most once per visit. For a page or form that needs the account. */
  requestAccount?: () => void;
  disconnect?: () => void;
};

export const AuthContext = createContext<AuthContextValue>({
  auth: { status: 'unauthenticated' },
  ownerName: null,
  refresh: () => {},
});

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

/**
 * Ask for the account when this component opens. Someone who declined or
 * signed out is not asked again; show them a Connect button instead.
 */
export function useAccountRequest(needed = true): void {
  const { requestAccount } = useAuth();
  // Before paint, so the page does not flash its signed-out state.
  useLayoutEffect(() => {
    if (needed) requestAccount?.();
  }, [needed, requestAccount]);
}
