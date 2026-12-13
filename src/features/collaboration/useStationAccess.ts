import { useEffect, useState } from 'react';
import { hasStationAccess } from '../../qortium/stationAccess';
import { getStationRole } from './collaborationService';
/** Returning to the app does not need a new check this soon after a good one. */
const RECHECK_AFTER_MS = 15_000;

export function useStationAccess(address: string | null) {
  const [state, setState] = useState<{
    address: string | null;
    canManage: boolean;
    owner: string | null;
    loading: boolean;
    error: string | null;
  }>({ address: null, canManage: false, owner: null, loading: true, error: null });
  useEffect(() => {
    if (!hasStationAccess()) return;
    let current = true;
    let sequence = 0;
    let checkedAt = Number.NEGATIVE_INFINITY;
    const check = () => {
      const request = ++sequence;
      void getStationRole(address, true)
        .then((role) => {
          if (current && request === sequence) {
            checkedAt = Date.now();
            setState({
              address,
              canManage: role.canManage,
              owner: role.registry.owner,
              loading: false,
              error: null,
            });
          }
        })
        .catch((error) => {
          if (!current || request !== sequence) return;
          checkedAt = Number.NEGATIVE_INFINITY;
          setState((previous) => ({
            address,
            canManage: previous.address === address && previous.canManage,
            owner: previous.owner,
            loading: false,
            error: error instanceof Error ? error.message : 'Cannot verify station access.',
          }));
        });
    };
    const recheck = () => {
      if (Date.now() - checkedAt >= RECHECK_AFTER_MS) check();
    };
    check();
    window.addEventListener('focus', recheck);
    return () => {
      current = false;
      window.removeEventListener('focus', recheck);
    };
  }, [address]);
  return {
    ...state,
    canManage: state.address === address && state.canManage,
    loading: state.address !== address || state.loading,
    enabled: hasStationAccess(),
  };
}
