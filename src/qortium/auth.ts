/* ============================================================
 * NodeFM Station — Qortal Auth
 *
 * Authentication and identity resolution.
 * All auth state flows through this module.
 * ============================================================ */

import { getSelectedAccount } from './bridge';
import { clearIdentityCaches, getAccountNames } from './identity';

export type AuthState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | {
      status: 'authenticated';
      address: string;
      name?: string;
      names?: string[];
    }
  | { status: 'error'; message: string };

let cachedAuthState: AuthState = { status: 'loading' };
let authResolvePromise: Promise<AuthState> | null = null;
let authResolveEpoch = 0;

/**
 * Resolve the current Hub account; Hub owns remembered auto-auth permissions.
 * Result is memoized — call `refreshAuth()` to force a re-fetch.
 */
export async function resolveAuth(): Promise<AuthState> {
  if (cachedAuthState.status === 'authenticated') {
    return cachedAuthState;
  }

  if (authResolvePromise) {
    return authResolvePromise;
  }

  const epoch = authResolveEpoch;

  authResolvePromise = resolveAuthInternal()
    .then((state) => {
      if (epoch === authResolveEpoch) {
        cachedAuthState = state;
      }

      return state;
    })
    .finally(() => {
      if (epoch === authResolveEpoch) {
        authResolvePromise = null;
      }
    });

  return authResolvePromise;
}

/** Error messages from Home that mean "no account selected" rather than a failure. */
const NO_ACCOUNT_MESSAGES = ['No account is selected for this tab.', 'No account is selected'];

function isNoAccountError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return NO_ACCOUNT_MESSAGES.some((msg) => error.message.includes(msg));
}

async function resolveAuthInternal(): Promise<AuthState> {
  try {
    const account = (await getSelectedAccount()) as
      | {
          address?: string;
          name?: string;
        }
      | null
      | undefined;

    if (!account || !account.address) {
      return { status: 'unauthenticated' };
    }

    // The address authenticates the account. Optional display-name discovery
    // must not turn a valid Hub account into an anonymous guest on node errors.
    const names = await getAccountNames(account.address).catch(() => []);
    return {
      status: 'authenticated',
      address: account.address,
      name: account.name ?? names[0],
      names,
    };
  } catch (error) {
    // Map "no selected account" to unauthenticated instead of error.
    // This is a normal state when the user hasn't selected an account in Home.
    if (isNoAccountError(error)) {
      return { status: 'unauthenticated' };
    }

    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Failed to resolve authentication.',
    };
  }
}

/**
 * Force re-fetch of auth state. A background check keeps the short-lived name
 * lookups: they are stored per address, so another account never gets them.
 */
export function refreshAuth(background = false): void {
  if (!background) clearIdentityCaches();
  authResolveEpoch += 1;
  cachedAuthState = { status: 'loading' };
  authResolvePromise = null;
}

/**
 * Check whether the given address matches the station owner.
 * Phase 1: simple address comparison against a hardcoded owner address
 * or one provided from station config.
 */
export function isStationOwner(userAddress: string | null, ownerAddress: string | null): boolean {
  if (!userAddress || !ownerAddress) return false;
  return userAddress === ownerAddress;
}

/** Revalidate an established Hub session when its app becomes active again. */
export function listenForAccountChanges(onChange: () => void): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible') onChange();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', onVisible);
  };
}

/** An in-memory identity expectation, never used as signing authority. */
export function getResolvedAccountAddress(): string | undefined {
  return cachedAuthState.status === 'authenticated' ? cachedAuthState.address : undefined;
}
