/* ============================================================
 * NodeFM Station — useRadioTimelineData
 *
 * Loads immutable playlist versions/track metadata for the
 * configured station. The pure timeline calculation remains
 * separate from this data-loading hook.
 * ============================================================ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useStation } from '../../station';
import { getCanonicalNodeFmAppIdentity } from '../../../qortium/navigation';
import { clearStationSnapshot, replaceStationSnapshot } from '../timeline/stationSnapshot';
import { useBackoffRetry } from '../../../hooks/useBackoffRetry';
import { recordStartupEvent } from '../../../services/perf/startupDiagnostics';
import { getNowUtcMs, syncClockWithNode } from '../timeline/clock';
import { adoptStationConfig, readStationConfig } from '../../station/services/stationStore';
import {
  applyTimelineUpdate,
  checkForTimelineUpdate,
  getRadioTimelineData,
  getRadioTimelineDataError,
  getRadioTimelineDataLoaded,
  getRadioTimelineDataLoading,
  isRadioTimelineDataCurrent,
  loadRadioTimelineData,
  resetRadioTimelineData,
  subscribeToRadioTimelineData,
  type RadioTimelineData,
} from '../timeline/radioTimelineDataStore';

/** How often an open app looks for a changed schedule. */
const UPDATE_CHECK_MS = 5 * 60_000;

/** Forms on the admin pages must not change under the person who edits them. */
const isAdminPage = () => /\/admin(\/|$)/.test(window.location.pathname);

export type UseRadioTimelineDataResult = {
  data: RadioTimelineData | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

export function useRadioTimelineData(): UseRadioTimelineDataResult {
  const { station, loaded: stationLoaded, publisherName } = useStation();
  const [data, setData] = useState<RadioTimelineData | null>(getRadioTimelineData());
  const [loaded, setLoaded] = useState(getRadioTimelineDataLoaded());
  const [loading, setLoading] = useState(getRadioTimelineDataLoading());
  const [error, setError] = useState<string | null>(getRadioTimelineDataError());
  const timelineStartRecordedRef = useRef(false);
  const timelineReadyRecordedRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribeToRadioTimelineData(() => {
      setData(getRadioTimelineData());
      setLoaded(getRadioTimelineDataLoaded());
      setLoading(getRadioTimelineDataLoading());
      setError(getRadioTimelineDataError());
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!stationLoaded || !station || !publisherName) {
      resetRadioTimelineData();
      setData(null);
      setLoaded(false);
      setLoading(false);
      setError(null);
      return;
    }

    if (isRadioTimelineDataCurrent(station, publisherName)) {
      setData(getRadioTimelineData());
      setLoaded(true);
      setLoading(false);
      setError(null);
      return;
    }

    resetRadioTimelineData();
    setData(null);
    setLoaded(false);
    setLoading(true);
    setError(null);
    loadRadioTimelineData(station, publisherName);
  }, [station, stationLoaded, publisherName]);

  useEffect(() => {
    if (loading && !timelineStartRecordedRef.current) {
      timelineStartRecordedRef.current = true;
      recordStartupEvent('TIMELINE_DATA_START');
    }

    if ((loaded || error) && !timelineReadyRecordedRef.current) {
      timelineReadyRecordedRef.current = true;
      recordStartupEvent('TIMELINE_DATA_READY', {
        completion: loaded ? 'success' : 'error',
        detail: error ?? undefined,
      });
    }
  }, [error, loaded, loading]);

  useEffect(() => {
    if (loaded && data) replaceStationSnapshot(data.station.publisherName, data);
  }, [data, loaded]);

  useEffect(() => {
    if (stationLoaded && !station) clearStationSnapshot(getCanonicalNodeFmAppIdentity().name);
  }, [station, stationLoaded]);

  const refresh = useCallback(async () => {
    if (!station || !publisherName) {
      return;
    }

    resetRadioTimelineData();
    setData(null);
    setLoaded(false);
    setLoading(true);
    setError(null);
    await loadRadioTimelineData(station, publisherName);
  }, [station, publisherName]);

  useBackoffRetry(error !== null && !loaded && !loading, loaded, () => {
    void refresh();
  });

  useEffect(() => {
    void syncClockWithNode();
  }, []);

  // Follow a changed program while the app stays open.
  useEffect(() => {
    if (!loaded || !publisherName) return;

    const check = window.setInterval(() => {
      void syncClockWithNode();
      if (!isAdminPage()) void checkForTimelineUpdate(() => readStationConfig(publisherName));
    }, UPDATE_CHECK_MS);
    const apply = window.setInterval(() => {
      if (isAdminPage()) return;
      const updated = applyTimelineUpdate(getNowUtcMs());
      if (updated) adoptStationConfig(updated.station);
    }, 1_000);

    return () => {
      window.clearInterval(check);
      window.clearInterval(apply);
    };
  }, [loaded, publisherName]);

  return { data, loaded, loading, error, refresh };
}
