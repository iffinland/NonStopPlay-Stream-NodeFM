/* ============================================================
 * NodeFM Station — Station Provider
 *
 * Loads the singleton station config from QDN and exposes
 * station metadata plus owner authorization.
 * ============================================================ */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/providers/authContext';
import { clearIdentityCaches } from '../../qortium/identity';
import { useBackoffRetry } from '../../hooks/useBackoffRetry';
import { usePublisherOwner } from './usePublisherOwner';
import { useStationAccess } from '../collaboration/useStationAccess';
import { getCanonicalNodeFmAppIdentity } from '../../qortium/navigation';
import { recordStartupEvent } from '../../services/perf/startupDiagnostics';
import type { Station } from '../../types/domain';
import { StationContext, type StationContextValue } from './stationContext';
import { setLikeBlockedAddresses } from '../likes/services/likeStore';
import { getBlockedAddressSet } from './blockedSenders';
import {
  createStation,
  editStation,
  type CreateStationInput,
  type EditStationInput,
  type StationSaveInput,
} from './services/stationService';
import {
  getStation,
  getStationError,
  getStationLoadAction,
  getStationLoaded,
  getStationLoading,
  getStationPublisherName,
  loadStationConfig,
  resetStationStore,
  saveStationConfig,
  subscribeToStationStore,
} from './services/stationStore';

export function StationProvider({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  const userAddress = auth.status === 'authenticated' ? auth.address : null;
  const [ownerRevision, setOwnerRevision] = useState(0);
  const publisherOwner = usePublisherOwner(
    getCanonicalNodeFmAppIdentity().name,
    userAddress,
    ownerRevision,
    auth,
  );
  const isOwner = publisherOwner.isOwner;
  const access = useStationAccess(userAddress);
  const canManage = isOwner || (access.enabled && access.canManage);

  const [station, setStation] = useState<Station | null>(getStation());
  const [loaded, setLoaded] = useState(getStationLoaded());
  const [loading, setLoading] = useState(getStationLoading());
  const [error, setError] = useState<string | null>(getStationError());
  const [publisherName, setPublisherName] = useState<string | null>(getStationPublisherName());
  const stationStartRecordedRef = useRef(false);
  const stationReadyRecordedRef = useRef(false);

  // Likes from blocked accounts are not counted for anyone.
  useEffect(() => {
    setLikeBlockedAddresses(getBlockedAddressSet(station));
  }, [station]);

  useEffect(() => {
    const unsubscribe = subscribeToStationStore(() => {
      setStation(getStation());
      setLoaded(getStationLoaded());
      setLoading(getStationLoading());
      setError(getStationError());
      setPublisherName(getStationPublisherName());
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    // The canonical NodeFM station config is published under the APP name,
    // never under the selected account's primary name. This keeps the clean
    // reset from accidentally resolving an old test identity.
    const action = getStationLoadAction(getCanonicalNodeFmAppIdentity().name);

    if (action === 'reuse') {
      setStation(getStation());
      setLoaded(getStationLoaded());
      setLoading(getStationLoading());
      setError(getStationError());
      setPublisherName(getStationPublisherName());
      return;
    }

    resetStationStore();
    setStation(null);
    setLoaded(false);
    setLoading(true);
    setError(null);
    setPublisherName(null);
    loadStationConfig(getCanonicalNodeFmAppIdentity().name);
  }, []);

  useEffect(() => {
    if (loading && !stationStartRecordedRef.current) {
      stationStartRecordedRef.current = true;
      recordStartupEvent('STATION_CONFIG_START');
    }

    if ((loaded || error) && !stationReadyRecordedRef.current) {
      stationReadyRecordedRef.current = true;
      recordStartupEvent('STATION_CONFIG_READY', {
        completion: loaded ? 'success' : 'error',
        detail: error ?? undefined,
      });
    }
  }, [error, loaded, loading]);

  // A temporary node error must not leave the station stopped until a manual
  // Retry. loadStationConfig ignores the call if a load is already running.
  useBackoffRetry(error !== null && !loaded && !loading, loaded, () => {
    void loadStationConfig(getCanonicalNodeFmAppIdentity().name);
  });

  const refresh = useCallback(async () => {
    clearIdentityCaches();
    setOwnerRevision((revision) => revision + 1);
    resetStationStore();
    setStation(null);
    setLoaded(false);
    setLoading(true);
    setError(null);
    setPublisherName(null);
    await loadStationConfig(getCanonicalNodeFmAppIdentity().name);
  }, []);

  const saveStation = useCallback(
    async (input: StationSaveInput) => {
      if (!userAddress) {
        throw new Error('An authenticated account is required to publish station configuration.');
      }

      const appIdentity = getCanonicalNodeFmAppIdentity();
      const publisherName = appIdentity.name;
      if (!canManage || !loaded || error) {
        throw new Error('A verified station administrator is required to edit this station.');
      }

      const nextStation = station
        ? editStation(station, input as EditStationInput)
        : createStation({
            ...(input as Omit<CreateStationInput, 'publisherName' | 'ownerAddress' | 'ownerName'>),
            ownerAddress: access.owner ?? userAddress,
            publisherName,
          });

      return saveStationConfig(nextStation, nextStation.publisherName);
    },
    [userAddress, station, loaded, error, canManage, access.owner],
  );

  const registeredOwnerAddress = access.owner;
  const ownerLookupLoading = publisherOwner.loading || (access.enabled && access.loading);
  const ownerLookupError = publisherOwner.error || (access.enabled ? access.error : null);
  const value = useMemo<StationContextValue>(
    () => ({
      station,
      loaded,
      loading,
      error,
      publisherName,
      isOwner,
      canManage,
      registeredOwnerAddress,
      ownerLookupLoading,
      ownerLookupError,
      saveStation,
      refresh,
    }),
    [
      station,
      loaded,
      loading,
      error,
      publisherName,
      isOwner,
      canManage,
      registeredOwnerAddress,
      ownerLookupLoading,
      ownerLookupError,
      saveStation,
      refresh,
    ],
  );

  return <StationContext.Provider value={value}>{children}</StationContext.Provider>;
}
