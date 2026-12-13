/* ============================================================
 * NodeFM Station — Station Config Store
 *
 * QDN-backed singleton Station resource store. The station is
 * discovered by a stable NodeFM identifier and is used by both
 * public listeners and the owner/admin surfaces.
 * ============================================================ */

import type { Station } from '../../../types/domain';
import {
  fetchQdnResourceData,
  getQdnResourceStatus,
  publishResource,
  qdnJsonPublishFileName,
} from '../../../qortium/qdn';
import { getCanonicalNodeFmAppIdentity } from '../../../qortium/navigation';
import { resolveNameWalletAddress } from '../../../qortium/identity';
import { isConfirmedQdnNotFoundError } from '../../../qortium/qdnReadError';
import {
  STATION_QDN_IDENTIFIER,
  STATION_QDN_SERVICE,
  deserializeStationFromQdn,
  serializeStationForQdn,
} from './stationService';
import { utf8ToBase64 } from '../../../utils/base64';

type StationListener = () => void;

let station: Station | null = null;
let stationLoaded = false;
let stationLoading = false;
let stationError: string | null = null;
let stationPublisherName: string | null = null;
let stationLoadKey: string | null = null;
let stationEpoch = 0;

const listeners = new Set<StationListener>();

function notify() {
  listeners.forEach((listener) => listener());
}

function stationLoadKeyFor(preferredName: string | null): string {
  return preferredName ?? '<global>';
}

// ── Public state accessors ─────────────────────────────────────────

export function subscribeToStationStore(listener: StationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getStation(): Station | null {
  return station;
}

export function getStationLoaded(): boolean {
  return stationLoaded;
}

export function getStationLoading(): boolean {
  return stationLoading;
}

export function getStationError(): string | null {
  return stationError;
}

export function getStationPublisherName(): string | null {
  return stationPublisherName;
}

export type StationLoadAction = 'reuse' | 'load';

export function getStationLoadAction(preferredName: string | null): StationLoadAction {
  const nextKey = stationLoadKeyFor(preferredName);

  if (!preferredName && stationLoadKey === '<global>' && (stationLoaded || stationLoading)) {
    return 'reuse';
  }

  if (preferredName && stationLoadKey === nextKey && (stationLoaded || stationLoading)) {
    return 'reuse';
  }

  return preferredName ? 'load' : stationLoadKey ? 'load' : 'load';
}

// ── QDN load/publish ───────────────────────────────────────────────

/** Read and verify the published station; null only when none is published. */
export async function readStationConfig(publisher: string): Promise<Station | null> {
  const ref = {
    service: STATION_QDN_SERVICE,
    name: publisher,
    identifier: STATION_QDN_IDENTIFIER,
  };
  // Independent of the config read; verified below before it is used.
  const ownerLookup = resolveNameWalletAddress(publisher);
  ownerLookup?.catch(() => undefined);
  // A Qortal node can report NOT_PUBLISHED before a missing download fails
  // with a generic "data unavailable". Only this explicit status is absence.
  const status = await getQdnResourceStatus(ref).catch(() => null);
  if (status?.status === 'NOT_PUBLISHED') return null;

  let payload: unknown;
  try {
    payload = await fetchQdnResourceData(ref);
  } catch (error) {
    // Only absence of the config is a normal bootstrap. Name-ownership errors
    // after a config was found must never become a fresh, claimable station.
    if (isConfirmedQdnNotFoundError(error)) return null;
    throw error;
  }
  const parsed = deserializeStationFromQdn(payload);
  if (!parsed) throw new Error('Invalid NodeFM station configuration payload.');
  if (parsed.publisherName !== publisher) {
    throw new Error('Station configuration publisher does not match this Qortal app.');
  }
  const owner = await ownerLookup;
  if (!owner || owner !== parsed.ownerAddress) {
    throw new Error('Station owner does not match the registered Qortal publisher.');
  }
  return parsed;
}

/** Use a verified newer station found while the app was open. */
export function adoptStationConfig(next: Station): void {
  if (!station || stationPublisherName !== next.publisherName) return;
  if (next.updatedAt <= station.updatedAt) return;
  station = next;
  notify();
}

export async function loadStationConfig(preferredName: string | null = null): Promise<void> {
  const publisher = preferredName?.trim() || getCanonicalNodeFmAppIdentity().name;
  const targetKey = stationLoadKeyFor(publisher);
  if (stationLoadKey === targetKey && (stationLoaded || stationLoading)) return;
  // Invalidate work started under a different app publisher.
  const epoch = ++stationEpoch;
  stationLoadKey = targetKey;
  station = null;
  stationPublisherName = null;
  stationLoaded = false;
  stationLoading = true;
  stationError = null;
  notify();
  try {
    const parsed = await readStationConfig(publisher);
    if (epoch !== stationEpoch) return;
    station = parsed;
    stationPublisherName = publisher;
    stationLoaded = true;
  } catch (error) {
    if (epoch !== stationEpoch) return;
    stationError = error instanceof Error ? error.message : 'Failed to load station configuration.';
  } finally {
    if (epoch === stationEpoch) {
      stationLoading = false;
      notify();
    }
  }
}

export async function saveStationConfig(
  nextStation: Station,
  publisherName: string,
): Promise<Station> {
  const json = serializeStationForQdn(nextStation);

  await publishResource({
    service: STATION_QDN_SERVICE,
    name: publisherName,
    identifier: STATION_QDN_IDENTIFIER,
    bytesBase64: utf8ToBase64(json),
    fileName: qdnJsonPublishFileName(STATION_QDN_IDENTIFIER),
    mimeType: 'application/json',
    title: nextStation.name,
    description: nextStation.description,
  });

  station = nextStation;
  stationPublisherName = publisherName;
  stationLoaded = true;
  stationError = null;
  notify();
  return nextStation;
}

export function resetStationStore(): void {
  station = null;
  stationLoaded = false;
  stationLoading = false;
  stationError = null;
  stationPublisherName = null;
  stationLoadKey = null;
  stationEpoch += 1;
  notify();
}
