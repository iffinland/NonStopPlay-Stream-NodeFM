/* ============================================================
 * NodeFM Station — Station Config Domain Service
 *
 * Pure validation/serialization/creation helpers for the
 * published Station resource. The actual QDN bridge remains
 * isolated in the store below.
 * ============================================================ */

import type {
  BlockedSender,
  ShowEffect,
  Station,
  StationEffects,
  StationJingles,
  StationMusicScope,
} from '../../../types/domain';
import { isValidDurationMs } from '../../../utils/duration';
import { generateId } from '../../../utils/id';
import { isRecord } from '../../../utils/record';
import { isNonEmptyTrimmedString } from '../../../utils/validation';

export const STATION_QDN_SERVICE = 'JSON';
export const STATION_QDN_IDENTIFIER = 'nodefm-station-config';

export const STATION_MUSIC_SCOPES = ['INTERNATIONAL', 'REGIONAL', 'MIXED'] as const;

export function isStationMusicScope(value: unknown): value is StationMusicScope {
  return typeof value === 'string' && STATION_MUSIC_SCOPES.includes(value as StationMusicScope);
}

export const MAX_JINGLES = 50;
export const MAX_SONGS_BETWEEN_JINGLES = 50;

export function isStationJingles(value: unknown): value is StationJingles {
  if (!isRecord(value)) return false;
  const { playlistId, everyTracks, tracks } = value;
  return (
    isNonEmptyTrimmedString(playlistId) &&
    Number.isInteger(everyTracks) &&
    (everyTracks as number) >= 1 &&
    (everyTracks as number) <= MAX_SONGS_BETWEEN_JINGLES &&
    Array.isArray(tracks) &&
    tracks.length > 0 &&
    tracks.length <= MAX_JINGLES &&
    tracks.every(
      (track) =>
        isRecord(track) &&
        isNonEmptyTrimmedString(track.trackId) &&
        isValidDurationMs(track.durationMs),
    )
  );
}

export const MAX_BLOCKED_SENDERS = 1000;

export function isBlockedSenderList(value: unknown): value is BlockedSender[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_BLOCKED_SENDERS &&
    value.every(
      (sender) =>
        isRecord(sender) &&
        isNonEmptyTrimmedString(sender.address) &&
        (sender.name === undefined || typeof sender.name === 'string') &&
        typeof sender.blockedAt === 'string',
    )
  );
}

export type CreateStationInput = {
  name: string;
  description?: string;
  publisherName: string;
  ownerAddress: string;
  ownerName?: string;
  timezone: string;
  defaultRotationPlaylistId: string;
  defaultRotationPlaylistVersionId: string;
  stationEpochUtc: string;
  messagingEnabled: boolean;
  tipsEnabled: boolean;
  musicScope?: StationMusicScope;
  jingles?: StationJingles;
  effects?: StationEffects;
};

export type EditStationInput = Partial<
  Pick<
    Station,
    | 'name'
    | 'description'
    | 'timezone'
    | 'defaultRotationPlaylistId'
    | 'defaultRotationPlaylistVersionId'
    | 'stationEpochUtc'
    | 'messagingEnabled'
    | 'tipsEnabled'
    | 'musicScope'
    | 'jingles'
    | 'blockedSenders'
    | 'effects'
  >
>;

const SHOW_EFFECTS: readonly ShowEffect[] = ['spotlights', 'lasers', 'neon'];

export function isStationEffects(value: unknown): value is StationEffects {
  return (
    isRecord(value) &&
    (value.christmasLights === 'off' ||
      value.christmasLights === 'on' ||
      value.christmasLights === 'season') &&
    (value.defaultEffect === undefined || SHOW_EFFECTS.includes(value.defaultEffect as ShowEffect))
  );
}

export type StationSaveInput =
  Omit<CreateStationInput, 'publisherName' | 'ownerAddress' | 'ownerName'> | EditStationInput;

export function getStationQdnIdentifier(): string {
  return STATION_QDN_IDENTIFIER;
}

export function isValidUtcTimestamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value.trim()) &&
    Number.isFinite(Date.parse(value))
  );
}

export function isStationConfigRecord(value: unknown): value is Station {
  if (!isRecord(value)) {
    return false;
  }

  const candidate = value as unknown as Station;

  return (
    typeof candidate.stationId === 'string' &&
    candidate.stationId.trim() !== '' &&
    isNonEmptyTrimmedString(candidate.name) &&
    isNonEmptyTrimmedString(candidate.publisherName) &&
    isNonEmptyTrimmedString(candidate.ownerAddress) &&
    isNonEmptyTrimmedString(candidate.timezone) &&
    isNonEmptyTrimmedString(candidate.defaultRotationPlaylistId) &&
    isNonEmptyTrimmedString(candidate.defaultRotationPlaylistVersionId) &&
    isValidUtcTimestamp(candidate.stationEpochUtc) &&
    typeof candidate.messagingEnabled === 'boolean' &&
    typeof candidate.tipsEnabled === 'boolean' &&
    (candidate.musicScope === undefined || isStationMusicScope(candidate.musicScope)) &&
    (candidate.ownerName === undefined || typeof candidate.ownerName === 'string') &&
    (candidate.description === undefined || typeof candidate.description === 'string')
  );
}

export function createStation(input: CreateStationInput): Station {
  if (!isNonEmptyTrimmedString(input.name)) {
    throw new Error('Station name must be a non-empty string.');
  }

  if (!isNonEmptyTrimmedString(input.ownerAddress)) {
    throw new Error('Station owner address is required.');
  }

  if (!isNonEmptyTrimmedString(input.publisherName)) {
    throw new Error('Station publisher name is required.');
  }

  if (!isNonEmptyTrimmedString(input.timezone)) {
    throw new Error('Station timezone is required.');
  }

  if (!isNonEmptyTrimmedString(input.defaultRotationPlaylistId)) {
    throw new Error('Default rotation playlist is required.');
  }

  if (!isNonEmptyTrimmedString(input.defaultRotationPlaylistVersionId)) {
    throw new Error('Default rotation playlist version is required.');
  }

  if (!isValidUtcTimestamp(input.stationEpochUtc)) {
    throw new Error('Station epoch must be a valid UTC timestamp.');
  }

  if (input.jingles !== undefined && !isStationJingles(input.jingles)) {
    throw new Error('Station jingles are invalid.');
  }

  const now = new Date().toISOString();

  return {
    schemaVersion: 1,
    stationId: generateId(),
    name: input.name.trim(),
    description: input.description,
    publisherName: input.publisherName.trim(),
    ownerName: input.ownerName?.trim(),
    ownerAddress: input.ownerAddress,
    timezone: input.timezone.trim(),
    defaultRotationPlaylistId: input.defaultRotationPlaylistId.trim(),
    defaultRotationPlaylistVersionId: input.defaultRotationPlaylistVersionId.trim(),
    stationEpochUtc: input.stationEpochUtc,
    messagingEnabled: input.messagingEnabled,
    tipsEnabled: input.tipsEnabled,
    ...(input.musicScope ? { musicScope: input.musicScope } : {}),
    ...(input.jingles ? { jingles: input.jingles } : {}),
    ...(input.effects && isStationEffects(input.effects) ? { effects: input.effects } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

export function editStation(station: Station, input: EditStationInput): Station {
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new Error('Station name must be a non-empty string.');
  }

  if (input.timezone !== undefined && !isNonEmptyTrimmedString(input.timezone)) {
    throw new Error('Station timezone is required.');
  }

  if (
    input.defaultRotationPlaylistId !== undefined &&
    !isNonEmptyTrimmedString(input.defaultRotationPlaylistId)
  ) {
    throw new Error('Default rotation playlist is required.');
  }

  if (
    input.defaultRotationPlaylistVersionId !== undefined &&
    !isNonEmptyTrimmedString(input.defaultRotationPlaylistVersionId)
  ) {
    throw new Error('Default rotation playlist version is required.');
  }

  if (input.stationEpochUtc !== undefined && !isValidUtcTimestamp(input.stationEpochUtc)) {
    throw new Error('Station epoch must be a valid UTC timestamp.');
  }

  if (input.musicScope !== undefined && !isStationMusicScope(input.musicScope)) {
    throw new Error('Station music scope is invalid.');
  }

  if (input.jingles !== undefined && !isStationJingles(input.jingles)) {
    throw new Error('Station jingles are invalid.');
  }

  if (input.blockedSenders !== undefined && !isBlockedSenderList(input.blockedSenders)) {
    throw new Error(`Up to ${MAX_BLOCKED_SENDERS} blocked senders are supported.`);
  }

  if (input.effects !== undefined && !isStationEffects(input.effects)) {
    throw new Error('Station effects are invalid.');
  }

  return {
    ...station,
    ...input,
    name: input.name !== undefined ? input.name.trim() : station.name,
    timezone: input.timezone !== undefined ? input.timezone.trim() : station.timezone,
    defaultRotationPlaylistId:
      input.defaultRotationPlaylistId !== undefined
        ? input.defaultRotationPlaylistId.trim()
        : station.defaultRotationPlaylistId,
    defaultRotationPlaylistVersionId:
      input.defaultRotationPlaylistVersionId !== undefined
        ? input.defaultRotationPlaylistVersionId.trim()
        : station.defaultRotationPlaylistVersionId,
    ...(input.musicScope !== undefined ? { musicScope: input.musicScope } : {}),
    updatedAt: new Date().toISOString(),
  };
}

export function serializeStationForQdn(station: Station): string {
  return JSON.stringify(station);
}

export function deserializeStationFromQdn(value: unknown): Station | null {
  if (!isRecord(value)) {
    return null;
  }

  const parsed = value as unknown as Station;

  if (!isStationConfigRecord(parsed)) {
    return null;
  }

  // Unusable jingles or block lists must not take the station off the air.
  const badJingles = parsed.jingles !== undefined && !isStationJingles(parsed.jingles);
  const badBlocks =
    parsed.blockedSenders !== undefined && !isBlockedSenderList(parsed.blockedSenders);
  const badEffects = parsed.effects !== undefined && !isStationEffects(parsed.effects);
  if (!badJingles && !badBlocks && !badEffects) return parsed;
  const station = { ...parsed };
  if (badJingles) delete station.jingles;
  if (badBlocks) delete station.blockedSenders;
  if (badEffects) delete station.effects;
  return station;
}
