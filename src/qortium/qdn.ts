/** Qortal QDN resources. Publication lives at the verified Hub boundary. */
import { sendBridgeRequest } from './bridge';
import type { QdnResourceRef } from '../types/domain';
import { requireAccountWrite } from './accountWriteGate';
import { hasStationAccess, usesStationDocumentManifest } from './stationAccess';
import {
  QdnResourceReadError,
  isBlockedQdnNameError,
  isConfirmedQdnNotFoundError,
} from './qdnReadError';
export * from './qortalPublishing';

// ── Search ──────────────────────────────────────────────────────────

export type QdnSearchParams = {
  service?: string;
  name?: string;
  query?: string;
  /** Part of the identifier; with `prefix`, its beginning. */
  identifier?: string;
  /** Newest first. */
  reverse?: boolean;
  mode?: 'ALL' | 'LATEST';
  limit?: number;
  /** Skip this many matches; used to read long results page by page. */
  offset?: number;
  includeMetadata?: boolean;
  includeStatus?: boolean;
  prefix?: boolean;
  exactMatchNames?: boolean;
};

export type QdnResourceInfo = {
  name: string;
  service: string;
  identifier?: string;
  size?: number;
  created?: number;
  updated?: number;
  metadata?: {
    title?: string;
    description?: string;
    category?: string;
    tags?: string[];
    mimeType?: string;
  };
  status?: {
    status: string;
    percentLoaded?: number;
    localChunkCount?: number;
    totalChunkCount?: number;
  };
};

/**
 * Search QDN resources. Compatible with the Qortium Home bridge
 * SEARCH_QDN_RESOURCES action.
 */
export async function searchQdnResources(params: QdnSearchParams): Promise<QdnResourceInfo[]> {
  const payload: Record<string, unknown> = {
    action: 'SEARCH_QDN_RESOURCES',
    mode: params.mode ?? 'ALL',
    limit: params.limit ?? 50,
  };

  if (params.service) payload.service = params.service;
  if (params.name) {
    payload.name = params.name;
    payload.exactMatchNames = params.exactMatchNames ?? true;
  }
  if (params.query) payload.query = params.query;
  if (params.identifier) payload.identifier = params.identifier;
  if (params.reverse) payload.reverse = true;
  if (params.offset) payload.offset = params.offset;
  if (params.includeMetadata) payload.includeMetadata = true;
  if (params.includeStatus) payload.includeStatus = true;
  if (params.prefix) payload.prefix = true;
  if (params.exactMatchNames !== undefined) payload.exactMatchNames = params.exactMatchNames;

  return sendBridgeRequest(payload) as Promise<QdnResourceInfo[]>;
}

// ── List ────────────────────────────────────────────────────────────

/**
 * List QDN resources. Compatible with the Qortium Home bridge
 * LIST_QDN_RESOURCES action.
 */
export async function listQdnResources(params: QdnSearchParams): Promise<QdnResourceInfo[]> {
  const payload: Record<string, unknown> = {
    action: 'LIST_QDN_RESOURCES',
    limit: params.limit ?? 50,
  };

  if (params.service) payload.service = params.service;
  if (params.name) payload.name = params.name;
  if (params.includeMetadata) payload.includeMetadata = true;
  if (params.includeStatus) payload.includeStatus = true;

  return sendBridgeRequest(payload) as Promise<QdnResourceInfo[]>;
}

// ── Resource Metadata ───────────────────────────────────────────────

export type QdnResourceMetadata = {
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  mimeType?: string;
  size?: number;
  created?: number;
  updated?: number;
};

export async function getQdnResourceMetadata(ref: QdnResourceRef): Promise<QdnResourceMetadata> {
  return sendBridgeRequest({
    action: 'GET_QDN_RESOURCE_METADATA',
    service: ref.service,
    name: ref.name,
    ...(ref.identifier ? { identifier: ref.identifier } : {}),
  }) as Promise<QdnResourceMetadata>;
}

// ── Resource Status ─────────────────────────────────────────────────

export type QdnResourceStatus = {
  status: string;
  percentLoaded?: number;
  localChunkCount?: number;
  totalChunkCount?: number;
};

export async function getQdnResourceStatus(
  ref: QdnResourceRef,
  build = false,
): Promise<QdnResourceStatus> {
  return sendBridgeRequest({
    action: 'GET_QDN_RESOURCE_STATUS',
    service: ref.service,
    name: ref.name,
    ...(build ? { build: true } : {}),
    ...(ref.identifier ? { identifier: ref.identifier } : {}),
  }) as Promise<QdnResourceStatus>;
}

const QDN_READY_STATUS = 'READY';
const QDN_BUILDABLE_STATUSES = new Set([
  'PUBLISHED',
  'MISSING_DATA',
  'DOWNLOADING',
  'DOWNLOADED',
  'BUILDING',
]);
const QDN_MISSING_STATUSES = new Set([
  'MISSING',
  'NOT_FOUND',
  'NOT PUBLISHED',
  'NOT_PUBLISHED',
  'DOES_NOT_EXIST',
]);

function normalizeQdnStatus(value: unknown): string {
  if (typeof value === 'string') {
    return value.toUpperCase();
  }

  if (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { status?: unknown }).status === 'string'
  ) {
    return (value as { status: string }).status.toUpperCase();
  }

  return '';
}

export type QdnReadinessProgress = {
  status: string;
  localChunkCount?: number;
  totalChunkCount?: number;
};

export type EnsureQdnResourceReadyOptions = {
  /** Consecutive status checks without any progress before giving up. */
  retries?: number;
  delayMs?: number;
  onProgress?: (progress: QdnReadinessProgress) => void;
  /** Stop waiting, for example because another track is live now. */
  isCancelled?: () => boolean;
};

const READINESS_STALL_CHECKS = 15;
/** While data is still missing, repeat the build request after this many checks. */
const BUILD_REQUEST_INTERVAL = 8;

/**
 * Wait for a QDN resource to become READY.
 *
 * Core reports READY only after the resource was built. A finished
 * download stays DOWNLOADED until somebody requests a build, so a build is
 * requested again whenever DOWNLOADED is seen, not only before polling.
 * Waiting continues while chunks arrive and stops after `retries` checks
 * without progress. Uncertainty never becomes a valid ready state.
 */
export async function ensureQdnResourceReady(
  ref: QdnResourceRef,
  options: EnsureQdnResourceReadyOptions = {},
): Promise<void> {
  const maxStalledChecks = Math.max(1, options.retries ?? READINESS_STALL_CHECKS);
  const delayMs = options.delayMs ?? 1200;
  const label = `${ref.service}/${ref.name}/${ref.identifier ?? 'default'}`;

  // Only a status not seen before counts as progress, so a node that moves
  // between two states cannot keep this waiting forever.
  const seenStatuses = new Set<string>();
  let lastChunkCount = -1;
  let stalledChecks = 0;
  let checksSinceBuild = Number.POSITIVE_INFINITY;

  /** Read (or build and read) the status; throws only for terminal states. */
  const check = async (build: boolean): Promise<{ status: string; progressed: boolean }> => {
    let value: unknown = null;
    try {
      value = await getQdnResourceStatus(ref, build);
    } catch (error) {
      // Build requests can race; the next check resolves the real state.
      if (!build && isConfirmedQdnNotFoundError(error)) {
        throw new QdnResourceReadError('NOT_FOUND', `QDN resource does not exist: ${label}`, error);
      }
      if (isBlockedQdnNameError(error)) {
        throw new QdnResourceReadError('BLOCKED', `QDN publisher is blocked: ${label}`, error);
      }
      return { status: '', progressed: false };
    }

    const status = normalizeQdnStatus(value);
    if (QDN_MISSING_STATUSES.has(status)) {
      throw new QdnResourceReadError('NOT_FOUND', `QDN resource does not exist: ${label}`);
    }
    if (status === 'BLOCKED') {
      throw new QdnResourceReadError('BLOCKED', `QDN publisher is blocked: ${label}`);
    }

    const counts = (typeof value === 'object' && value !== null ? value : {}) as QdnResourceStatus;
    const chunkCount = counts.localChunkCount ?? 0;
    const progressed = chunkCount > lastChunkCount || (status !== '' && !seenStatuses.has(status));
    lastChunkCount = Math.max(lastChunkCount, chunkCount);
    seenStatuses.add(status);

    options.onProgress?.({
      status,
      localChunkCount: counts.localChunkCount,
      totalChunkCount: counts.totalChunkCount,
    });
    return { status, progressed };
  };

  for (;;) {
    if (options.isCancelled?.()) {
      throw new Error(`Waiting for a QDN resource was cancelled: ${label}`);
    }

    let { status, progressed } = await check(false);
    if (status === QDN_READY_STATUS) return;

    checksSinceBuild += 1;
    if (
      QDN_BUILDABLE_STATUSES.has(status) &&
      (status === 'DOWNLOADED' || checksSinceBuild >= BUILD_REQUEST_INTERVAL)
    ) {
      checksSinceBuild = 0;
      const built = await check(true);
      if (built.status === QDN_READY_STATUS) return;
      status = built.status || status;
      progressed ||= built.progressed;
    }

    stalledChecks = progressed ? 0 : stalledChecks + 1;
    if (stalledChecks >= maxStalledChecks) break;

    await new Promise<void>((resolve) => {
      setTimeout(resolve, delayMs);
    });
  }

  throw new QdnResourceReadError('UNAVAILABLE', `QDN resource is not ready: ${label}`);
}

/** One quick check: can this resource be played now without a download? */
export async function isQdnResourceReady(ref: QdnResourceRef): Promise<boolean> {
  try {
    const status = normalizeQdnStatus(await getQdnResourceStatus(ref));
    if (status !== 'DOWNLOADED') return status === QDN_READY_STATUS;
    return normalizeQdnStatus(await getQdnResourceStatus(ref, true)) === QDN_READY_STATUS;
  } catch {
    return false;
  }
}

// ── Resource URL ────────────────────────────────────────────────────

/**
 * Validate the current Qortium Home GET_QDN_RESOURCE_URL contract.
 *
 * Current Home returns the render URL as a raw string, not an
 * `{ url: string }` envelope.
 */
export function requireQdnResourceUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('GET_QDN_RESOURCE_URL did not return a resource URL string.');
  }

  return value;
}

/**
 * Get the ordinary render URL for a QDN resource.
 * Media playback should use getQdnResourceStreamUrl() instead so Home can
 * provide the platform-appropriate ranged stream transport.
 */
export async function getQdnResourceUrl(ref: QdnResourceRef): Promise<string> {
  const result = await sendBridgeRequest({
    action: 'GET_QDN_RESOURCE_URL',
    service: ref.service,
    name: ref.name,
    ...(ref.identifier ? { identifier: ref.identifier } : {}),
  });

  return requireQdnResourceUrl(result);
}

/** Validate the current Qortium Home media stream URL contract. */
export function requireQdnResourceStreamUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('GET_QDN_RESOURCE_STREAM_URL did not return a resource URL string.');
  }

  return value;
}

/** Resolve the Qortal resource endpoint used by audio and image elements. */
export async function getQdnResourceStreamUrl(ref: QdnResourceRef): Promise<string> {
  // Qortal's resource endpoint supplies Range/206; Home's stream action does not exist.
  return getQdnResourceUrl(ref);
}

export type QdnBackgroundAudioItem = {
  artist?: string;
  durationMs: number;
  endPositionMs: number;
  expectedStartUtcMs: number;
  mediaId: string;
  resource: QdnResourceRef;
  title: string;
};

export type QdnBackgroundAudioStatus = {
  currentIndex: number;
  currentPositionMs: number;
  hasQueue: boolean;
  isPlaying: boolean;
  mediaId: string | null;
  playbackState: 'idle' | 'buffering' | 'ready' | 'ended';
  playWhenReady: boolean;
};

export async function supportsQdnBackgroundAudio(): Promise<boolean> {
  // Only foreground playback is in scope for the Qortal version.
  return false;
}

export async function setQdnBackgroundAudioQueue(
  items: readonly QdnBackgroundAudioItem[],
  startPositionMs: number,
): Promise<QdnBackgroundAudioStatus> {
  return sendBridgeRequest({
    action: 'SET_QDN_BACKGROUND_AUDIO_QUEUE',
    items: items.map((item) => ({
      artist: item.artist,
      durationMs: item.durationMs,
      endPositionMs: item.endPositionMs,
      expectedStartUtcMs: item.expectedStartUtcMs,
      mediaId: item.mediaId,
      service: item.resource.service,
      name: item.resource.name,
      ...(item.resource.identifier ? { identifier: item.resource.identifier } : {}),
      title: item.title,
    })),
    playWhenReady: true,
    startIndex: 0,
    startPositionMs: Math.max(0, Math.round(startPositionMs)),
  });
}

export async function controlQdnBackgroundAudio(
  command: 'pause' | 'play' | 'stop',
): Promise<QdnBackgroundAudioStatus> {
  return sendBridgeRequest({ action: 'CONTROL_QDN_BACKGROUND_AUDIO', command });
}

export async function getQdnBackgroundAudioStatus(): Promise<QdnBackgroundAudioStatus> {
  return sendBridgeRequest({ action: 'GET_QDN_BACKGROUND_AUDIO_STATUS' });
}

// ── Remove Station Resource ─────────────────────────────────────────

/**
 * Remove a station record. Qortal has no delete transaction: the station
 * access layer turns this into a signed removal marker in the station
 * document, so only records that layer manages can be removed.
 */
export async function removeStationResource(ref: QdnResourceRef): Promise<unknown> {
  if (hasStationAccess() && !usesStationDocumentManifest(ref.service, ref.name, ref.identifier)) {
    throw new Error(
      `Only station records can be removed: ${ref.service}/${ref.name}/${ref.identifier ?? 'default'}. Nothing was published.`,
    );
  }
  await requireAccountWrite('DELETE_QDN_RESOURCE');

  return sendBridgeRequest({
    action: 'DELETE_QDN_RESOURCE',
    service: ref.service,
    name: ref.name,
    ...(ref.identifier ? { identifier: ref.identifier } : {}),
  });
}

// ── Fetch Resource ──────────────────────────────────────────────────

/**
 * Canonical decoder for the current Qortium Home FETCH_QDN_RESOURCE
 * contract.
 *
 * Home's `fetchNodeApiPayload` returns the node response `data` directly:
 * - already parsed JSON (objects, arrays, or JSON primitives);
 * - raw string content for non-JSON bodies or when JSON parsing fails;
 * - `null` for an empty body.
 *
 * This decoder normalizes those cases without inventing `{ body }` or
 * `{ data }` envelopes. Malformed JSON-looking strings fail explicitly
 * rather than being passed through as valid content.
 */
export function decodeQdnResourcePayload(value: unknown): unknown {
  if (value === null || value === undefined) {
    throw new Error('QDN resource payload is empty.');
  }

  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();

  if (!trimmed) {
    throw new Error('QDN resource payload is empty.');
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch (error) {
      throw new Error(
        `QDN resource payload is malformed JSON: ${
          error instanceof Error ? error.message : 'parse failed'
        }`,
      );
    }
  }

  return value;
}

/**
 * Fetch a QDN resource and decode it with the current production
 * contract. Use this for bounded whole-resource reads such as JSON
 * metadata records.
 */
export async function fetchQdnResourceData(ref: QdnResourceRef): Promise<unknown> {
  let result: unknown;

  try {
    result = await sendBridgeRequest({
      action: 'FETCH_QDN_RESOURCE',
      service: ref.service,
      name: ref.name,
      ...(ref.identifier ? { identifier: ref.identifier } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'QDN resource fetch failed.';

    throw new QdnResourceReadError(
      isConfirmedQdnNotFoundError(error)
        ? 'NOT_FOUND'
        : isBlockedQdnNameError(error)
          ? 'BLOCKED'
          : 'UNAVAILABLE',
      message,
      error,
    );
  }

  try {
    return decodeQdnResourcePayload(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'QDN resource payload is malformed.';

    throw new QdnResourceReadError('MALFORMED', message, error);
  }
}
