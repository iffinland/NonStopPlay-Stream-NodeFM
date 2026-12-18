/* ============================================================
 * NodeFM Station — Like Store
 *
 * QDN-backed public Like record store. Unlike the account-scoped
 * owner stores, Likes are public user actions discovered across
 * publishers using mode=ALL and reduced to per-track aggregates.
 * ============================================================ */

import {
  fetchQdnResourceData,
  publishResource,
  qdnJsonPublishFileName,
} from '../../../qortium/qdn';
import { resolveNameWalletAddress } from '../../../qortium/identity';
import { isBlockedQdnNameError, isConfirmedQdnNotFoundError } from '../../../qortium/qdnReadError';
import { searchAllQdnResources } from '../../../qortium/searchAll';
import { mapWithConcurrency } from '../../../utils/mapConcurrent';
import type { TrackLikeAggregate, TrackLikeRecord } from './likeService';
import {
  LIKE_IDENTIFIER_PREFIX,
  LIKE_QDN_SERVICE,
  buildTrackLikeEnvelope,
  buildTrackLikeIdentifier,
  classifyInvalidTrackLikeEnvelope,
  deserializeTrackLikeEnvelopeFromQdn,
  isTrackLikeIdentifierForPair,
  normalizeName,
  normalizeWalletAddress,
  reduceTrackLikeRecords,
  serializeTrackLikeEnvelopeForQdn,
  type LikeDiagnostic,
  type LikeIdentityValidator,
  type LikeState,
} from './likeService';
import { utf8ToBase64 } from '../../../utils/base64';

/** Concurrent Like record reads; Likes come from many listener publishers. */
// Browsers allow about six connections per host; leave room for the radio.
const LIKE_FETCH_CONCURRENCY = 3;

type LikeListener = () => void;

let likeRecords: TrackLikeRecord[] = [];
let likeLoaded = false;
let likeLoading = false;
let likeError: string | null = null;
let likeDiagnostics: LikeDiagnostic[] = [];
let likeIncomplete = false;
let likeEpoch = 0;
let likeLoadPromise: Promise<void> | null = null;

const walletByName = new Map<string, string | null>();
const listeners = new Set<LikeListener>();

function notify() {
  listeners.forEach((listener) => listener());
}

// Accounts the station has blocked: their Likes are not counted anywhere.
let blockedAddresses = new Set<string>();

export function setLikeBlockedAddresses(addresses: Iterable<string>): void {
  const next = new Set([...addresses].map(normalizeWalletAddress));
  if (next.size === blockedAddresses.size && [...next].every((a) => blockedAddresses.has(a))) {
    return;
  }
  blockedAddresses = next;
  notify();
}

function identityValidator(): LikeIdentityValidator {
  return {
    validatePublisher: (metadata, claimedPublisherName) =>
      normalizeName(metadata.publisherName) === normalizeName(claimedPublisherName)
        ? { ok: true }
        : {
            ok: false,
            code: 'IDENTITY_UNVERIFIED',
            detail: 'Like publisher name does not match the QDN resource publisher.',
          },
    validateWalletBinding: (publisherName, walletAddress) => {
      if (blockedAddresses.has(normalizeWalletAddress(walletAddress))) {
        return { ok: false, code: 'SENDER_BLOCKED', detail: 'The station blocked this account.' };
      }
      const resolvedAddress = walletByName.get(normalizeName(publisherName));
      return resolvedAddress === normalizeWalletAddress(walletAddress)
        ? { ok: true }
        : {
            ok: false,
            code: 'IDENTITY_UNVERIFIED',
            detail: 'Like wallet address does not match the verified Qortal name owner.',
          };
    },
  };
}

export function subscribeToLikeStore(listener: LikeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLikeRecords(): TrackLikeRecord[] {
  return [...likeRecords];
}

export function getLikeLoaded(): boolean {
  return likeLoaded;
}

export function getLikeLoading(): boolean {
  return likeLoading;
}

export function getLikeError(): string | null {
  return likeError;
}

export function getLikeIncomplete(): boolean {
  return likeIncomplete;
}

export function getLikeDiagnostics(): LikeDiagnostic[] {
  return [...likeDiagnostics];
}

export function getTrackLikeAggregate(
  trackId: string,
  records: TrackLikeRecord[] = likeRecords,
): TrackLikeAggregate {
  return reduceTrackLikeRecords(trackId, records, identityValidator());
}

export function isTrackLikedByUser(
  trackId: string,
  userAddress: string | null,
  records: TrackLikeRecord[] = likeRecords,
): boolean {
  if (!userAddress) {
    return false;
  }

  const aggregate = getTrackLikeAggregate(trackId, records);
  return aggregate.actors[normalizeWalletAddress(userAddress)]?.state === 'active';
}

/**
 * Tracks the user likes now, the most recently liked first. Only records
 * that pass the same checks as the like counts are used.
 */
export function getTrackIdsLikedByUser(
  userAddress: string | null,
  records: TrackLikeRecord[] = likeRecords,
): string[] {
  if (!userAddress) return [];
  const address = normalizeWalletAddress(userAddress);
  const latest = new Map<string, number>();
  for (const record of records) {
    if (normalizeWalletAddress(record.envelope.body.walletAddress) !== address) continue;
    const time = record.metadata.updated ?? record.metadata.created;
    const trackId = record.envelope.targetId;
    if (time > (latest.get(trackId) ?? -1)) latest.set(trackId, time);
  }
  return [...latest.entries()]
    .filter(([trackId]) => isTrackLikedByUser(trackId, userAddress, records))
    .sort((left, right) => right[1] - left[1])
    .map(([trackId]) => trackId);
}

function resourceMetadata(result: {
  name?: string;
  service?: string;
  identifier?: string;
  created?: number;
  updated?: number;
}): {
  service: string;
  publisherName: string;
  identifier: string;
  created: number;
  updated: number | null;
} | null {
  if (
    typeof result.name !== 'string' ||
    !result.name.trim() ||
    typeof result.service !== 'string' ||
    !result.service.trim() ||
    typeof result.identifier !== 'string' ||
    !result.identifier.trim() ||
    typeof result.created !== 'number' ||
    !Number.isSafeInteger(result.created)
  ) {
    return null;
  }

  return {
    service: result.service.trim(),
    publisherName: result.name.trim(),
    identifier: result.identifier.trim(),
    created: result.created,
    updated:
      typeof result.updated === 'number' && Number.isSafeInteger(result.updated)
        ? result.updated
        : null,
  };
}

async function loadLikeRecordsInternal(): Promise<void> {
  likeIncomplete = false;

  const { results, complete } = await searchAllQdnResources({
    service: LIKE_QDN_SERVICE,
    query: LIKE_IDENTIFIER_PREFIX,
    prefix: true,
    mode: 'ALL',
    includeMetadata: true,
  });

  type LikeOutcome =
    | { kind: 'skip' }
    | { kind: 'diagnostic'; diagnostic: LikeDiagnostic; unavailable?: true }
    | { kind: 'record'; record: TrackLikeRecord };
  type LikeCandidate = { metadata: NonNullable<ReturnType<typeof resourceMetadata>> };

  // Classify discovery rows in order first (deduplication keeps the first
  // occurrence), then fetch the candidates concurrently and assemble every
  // outcome in discovery order so records and diagnostics stay deterministic.
  const seenIdentifiers = new Set<string>();
  const planned: Array<LikeOutcome | LikeCandidate> = results.map((result) => {
    const metadata = resourceMetadata(result);
    const identifier = typeof result.identifier === 'string' ? result.identifier : '<unknown>';

    if (!metadata) {
      return {
        kind: 'diagnostic',
        diagnostic: {
          code: 'INVALID_METADATA',
          identifier,
          detail: 'Like discovery result is missing trusted QDN metadata.',
        },
      };
    }

    if (
      !metadata.identifier.startsWith(LIKE_IDENTIFIER_PREFIX) ||
      seenIdentifiers.has(metadata.identifier)
    ) {
      return { kind: 'skip' };
    }

    seenIdentifiers.add(metadata.identifier);
    return { metadata };
  });

  const outcomes = await mapWithConcurrency(
    planned,
    LIKE_FETCH_CONCURRENCY,
    async (item): Promise<LikeOutcome> => {
      if (!('metadata' in item)) return item;
      const { metadata } = item;
      const identifier = metadata.identifier;

      let payload: unknown;
      try {
        payload = await fetchQdnResourceData({
          service: LIKE_QDN_SERVICE,
          name: metadata.publisherName,
          identifier: metadata.identifier,
        });
      } catch (error) {
        // Only a confirmed absence is skipped silently; any other read failure
        // keeps the load incomplete instead of hiding the Like.
        // A publisher blocked by the node's operator is hidden on purpose.
        if (isConfirmedQdnNotFoundError(error) || isBlockedQdnNameError(error)) {
          return { kind: 'skip' };
        }

        return {
          kind: 'diagnostic',
          unavailable: true,
          diagnostic: {
            code: 'MALFORMED_ENVELOPE',
            identifier,
            detail: `Like resource is unavailable: ${
              error instanceof Error ? error.message : 'unknown error'
            }`,
          },
        };
      }

      const envelope = deserializeTrackLikeEnvelopeFromQdn(payload);
      if (!envelope) {
        return {
          kind: 'diagnostic',
          diagnostic: {
            code: classifyInvalidTrackLikeEnvelope(payload),
            identifier,
            detail: 'invalid Like envelope',
          },
        };
      }

      if (
        envelope.recordId !== metadata.identifier ||
        !isTrackLikeIdentifierForPair(
          metadata.identifier,
          envelope.body.targetId,
          envelope.body.walletAddress,
        )
      ) {
        return {
          kind: 'diagnostic',
          diagnostic: {
            code: 'IDENTIFIER_MISMATCH',
            identifier,
            detail: 'Like resource identifier does not match the target/actor pair.',
          },
        };
      }

      const normalizedName = normalizeName(metadata.publisherName);
      if (!walletByName.has(normalizedName)) {
        try {
          walletByName.set(normalizedName, await resolveNameWalletAddress(metadata.publisherName));
        } catch {
          walletByName.set(normalizedName, null);
        }
      }

      return { kind: 'record', record: { metadata, envelope } };
    },
  );

  const loaded: TrackLikeRecord[] = [];
  const diagnostics: LikeDiagnostic[] = [];
  for (const outcome of outcomes) {
    if (outcome.kind === 'record') loaded.push(outcome.record);
    if (outcome.kind === 'diagnostic') {
      diagnostics.push(outcome.diagnostic);
      if (outcome.unavailable) likeIncomplete = true;
    }
  }

  likeRecords = loaded;
  likeDiagnostics = diagnostics;
  likeIncomplete =
    !complete ||
    likeIncomplete ||
    diagnostics.some((diagnostic) => diagnostic.detail.startsWith('Like resource is unavailable'));
  likeLoaded = true;
}

export async function loadLikeRecords(force = false): Promise<void> {
  if (likeLoaded && !force) {
    return;
  }

  if (likeLoading && !force) {
    if (likeLoadPromise) {
      return likeLoadPromise;
    }

    return;
  }

  if (force && likeLoadPromise) {
    likeEpoch += 1;
    likeLoaded = false;
    likeRecords = [];
    likeDiagnostics = [];
    likeError = null;
    likeIncomplete = false;
    likeLoading = false;
    likeLoadPromise = null;
  }

  const epoch = likeEpoch;
  likeLoading = true;
  likeError = null;
  notify();

  likeLoadPromise = loadLikeRecordsInternal()
    .then(() => {
      if (epoch === likeEpoch) {
        likeLoaded = true;
      }
    })
    .catch((error) => {
      if (epoch === likeEpoch) {
        likeError = error instanceof Error ? error.message : 'Failed to load Like records.';
      }
    })
    .finally(() => {
      if (epoch === likeEpoch) {
        likeLoading = false;
        likeLoadPromise = null;
        notify();
      }
    });

  return likeLoadPromise;
}

export async function refreshLikeRecords(): Promise<void> {
  await loadLikeRecords(true);
}

export async function setTrackLike(
  trackId: string,
  state: LikeState,
  publisherName: string,
  userAddress: string,
): Promise<void> {
  if (!publisherName.trim()) {
    throw new Error('A registered Qortal name is required to publish a Like.');
  }

  if (!userAddress.trim()) {
    throw new Error('An authenticated account is required to publish a Like.');
  }

  const identifier = buildTrackLikeIdentifier(trackId, userAddress);
  const envelope = buildTrackLikeEnvelope(
    {
      operation: 'like',
      targetType: 'track',
      targetId: trackId,
      state,
      publisherName: publisherName.trim(),
      walletAddress: userAddress.trim(),
    },
    identifier,
  );
  await publishResource({
    service: LIKE_QDN_SERVICE,
    name: publisherName.trim(),
    identifier,
    bytesBase64: utf8ToBase64(serializeTrackLikeEnvelopeForQdn(envelope)),
    fileName: qdnJsonPublishFileName(identifier),
    mimeType: 'application/json',
    title: state === 'active' ? 'Track Like' : 'Track Unlike',
  });

  await refreshLikeRecords();
}

export function resetLikeStore(): void {
  blockedAddresses = new Set();
  likeEpoch += 1;
  likeRecords = [];
  likeLoaded = false;
  likeLoading = false;
  likeError = null;
  likeDiagnostics = [];
  likeIncomplete = false;
  likeLoadPromise = null;
  walletByName.clear();
  notify();
}
