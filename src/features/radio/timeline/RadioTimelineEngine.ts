/* ============================================================
 * NodeFM Station — Radio Timeline Engine
 *
 * Deterministic, pure domain implementation. All inputs are
 * explicit and no wall clock is read here.
 *
 * Performance (B-05): the live player resolves the timeline several
 * times per second. Work that depends only on the immutable inputs
 * (schedule validation/sorting, version validity, track permutations,
 * durations) is memoized by input identity in WeakMaps. Outputs are
 * identical to the uncached implementation; inputs must be treated as
 * immutable, which the radio data store already guarantees.
 * ============================================================ */

import type {
  DynamicProgramOccurrence,
  PlaylistVersionTrack,
  ScheduleEvent,
  Station,
  StationJingles,
} from '../../../types/domain';
import type {
  LiveState,
  PlaybackSourceTimeline,
  PlaybackTrackOrderResult,
  RecentTrack,
  TimelineFailure,
  TimelineInput,
  TimelineResult,
  UpcomingResult,
  UpcomingTrack,
} from './timelineTypes';
import {
  floorMod,
  getPlaylistDurationMs,
  isValidDynamicOccurrenceRecord,
  isValidPlaylistVersionRecord,
  locateTrackAtPosition,
  parseUtcTimestampMs,
} from './timelineMath';
import {
  avoidImmediateTrackRepeat,
  buildAutoDjSessionPermutationSeed,
  buildScheduledPlaylistPermutationSeed,
  permutePlaylistVersionTracks,
  resolveAutoDjSessionBoundaryUtcMs,
  separateArtists,
} from './playbackPermutation';

type ActiveEventResolution =
  | { status: 'none' }
  | { status: 'ok'; event: ScheduleEvent }
  | { status: 'error'; failure: TimelineFailure };

type PreparedScheduleEvent = { event: ScheduleEvent; startUtcMs: number; endUtcMs: number };

type PreparedSchedule =
  | { status: 'ok'; events: readonly PreparedScheduleEvent[] }
  | { status: 'error'; failure: TimelineFailure };

const preparedSchedules = new WeakMap<readonly ScheduleEvent[], PreparedSchedule>();
const validVersionRecords = new WeakMap<object, boolean>();
const validOccurrenceRecords = new WeakMap<object, boolean>();
const playlistDurations = new WeakMap<readonly PlaylistVersionTrack[], number>();
const permutations = new WeakMap<
  readonly PlaylistVersionTrack[],
  Map<string, PlaylistVersionTrack[]>
>();
// Seeds change per scheduled occurrence and AutoDJ session; keep only the
// most recent few per track list so long sessions stay bounded.
const MAX_PERMUTATIONS_PER_TRACK_LIST = 8;

function isValidVersionCached(version: unknown): boolean {
  if (!version || typeof version !== 'object') return isValidPlaylistVersionRecord(version);
  let valid = validVersionRecords.get(version);
  if (valid === undefined) {
    valid = isValidPlaylistVersionRecord(version);
    validVersionRecords.set(version, valid);
  }
  return valid;
}

function isValidOccurrenceCached(occurrence: unknown): boolean {
  if (!occurrence || typeof occurrence !== 'object') {
    return isValidDynamicOccurrenceRecord(occurrence);
  }
  let valid = validOccurrenceRecords.get(occurrence);
  if (valid === undefined) {
    valid = isValidDynamicOccurrenceRecord(occurrence);
    validOccurrenceRecords.set(occurrence, valid);
  }
  return valid;
}

function playlistDurationMs(tracks: readonly PlaylistVersionTrack[]): number {
  let duration = playlistDurations.get(tracks);
  if (duration === undefined) {
    duration = getPlaylistDurationMs(tracks);
    playlistDurations.set(tracks, duration);
  }
  return duration;
}

/**
 * Memoized deterministic permutation. The cached array is frozen: callers
 * never mutate a playback order, and freezing turns any future mutation
 * into an immediate error instead of silent cross-call corruption.
 */
function permuteTracksCached(
  tracks: readonly PlaylistVersionTrack[],
  seed: string,
): PlaylistVersionTrack[] {
  let bySeed = permutations.get(tracks);
  if (!bySeed) {
    bySeed = new Map();
    permutations.set(tracks, bySeed);
  }
  let order = bySeed.get(seed);
  if (!order) {
    order = Object.freeze(permutePlaylistVersionTracks(tracks, seed)) as PlaylistVersionTrack[];
    if (bySeed.size >= MAX_PERMUTATIONS_PER_TRACK_LIST) {
      bySeed.delete(bySeed.keys().next().value!);
    }
    bySeed.set(seed, order);
  }
  return order;
}

const separatedOrders = new WeakMap<readonly PlaylistVersionTrack[], PlaylistVersionTrack[]>();

/** The shuffled order on air. A version without artists keeps its plain order. */
function shuffleForAirCached(
  tracks: readonly PlaylistVersionTrack[],
  seed: string,
): PlaylistVersionTrack[] {
  const shuffled = permuteTracksCached(tracks, seed);
  let separated = separatedOrders.get(shuffled);
  if (!separated) {
    separated = shuffled.some((track) => track.artist)
      ? (Object.freeze(separateArtists(shuffled)) as PlaylistVersionTrack[])
      : shuffled;
    separatedOrders.set(shuffled, separated);
  }
  return separated;
}

const repeatAdjustedOrders = new WeakMap<
  readonly PlaylistVersionTrack[],
  Map<string, PlaylistVersionTrack[]>
>();

/**
 * Memoized avoidImmediateTrackRepeat over a cached permutation, so the
 * default-rotation playback order keeps one identity for a whole AutoDJ
 * session (B-07: the player derives stable candidates from it).
 */
function avoidImmediateTrackRepeatCached(
  order: readonly PlaylistVersionTrack[],
  previousTrackId: string | null,
): PlaylistVersionTrack[] {
  let byPrevious = repeatAdjustedOrders.get(order);
  if (!byPrevious) {
    byPrevious = new Map();
    repeatAdjustedOrders.set(order, byPrevious);
  }
  const key = previousTrackId ?? '';
  let adjusted = byPrevious.get(key);
  if (!adjusted) {
    adjusted = Object.freeze(
      avoidImmediateTrackRepeat(order, previousTrackId),
    ) as PlaylistVersionTrack[];
    if (byPrevious.size >= MAX_PERMUTATIONS_PER_TRACK_LIST) {
      byPrevious.delete(byPrevious.keys().next().value!);
    }
    byPrevious.set(key, adjusted);
  }
  return adjusted;
}

const ordersWithJingles = new WeakMap<
  readonly PlaylistVersionTrack[],
  WeakMap<StationJingles, PlaylistVersionTrack[]>
>();

/**
 * Put one jingle after every `everyTracks` songs. A shorter playlist gets one
 * at its end. Memoized so the playback order keeps one identity (B-07).
 */
function addJingles(
  order: PlaylistVersionTrack[],
  jingles: StationJingles | undefined,
  seed: string,
): PlaylistVersionTrack[] {
  if (!jingles || jingles.tracks.length === 0) return order;

  let byJingles = ordersWithJingles.get(order);
  if (!byJingles) {
    byJingles = new WeakMap();
    ordersWithJingles.set(order, byJingles);
  }
  let result = byJingles.get(jingles);
  if (!result) {
    const jingleOrder = permuteTracksCached(jingles.tracks, seed);
    const interval = Math.min(Math.max(1, jingles.everyTracks), order.length);
    let used = 0;
    result = Object.freeze(
      order.flatMap((track, index) =>
        (index + 1) % interval === 0 ? [track, jingleOrder[used++ % jingleOrder.length]] : [track],
      ),
    ) as PlaylistVersionTrack[];
    byJingles.set(jingles, result);
  }
  return result;
}

type SourceResolution =
  { status: 'ok'; source: PlaybackSourceTimeline } | { status: 'error'; failure: TimelineFailure };

function failure(
  status: TimelineFailure['status'],
  code: TimelineFailure['code'],
  message: string,
): TimelineFailure {
  return { status, code, message };
}

function validateStationConfig(station: Station | null): TimelineFailure | null {
  if (!station) {
    return failure('no-program', 'no-station-config', 'No station configuration is available.');
  }

  if (
    typeof station.defaultRotationPlaylistVersionId !== 'string' ||
    station.defaultRotationPlaylistVersionId.trim() === '' ||
    parseUtcTimestampMs(station.stationEpochUtc) === null
  ) {
    return failure(
      'error',
      'malformed-station-config',
      'Station configuration is missing a valid default rotation version or epoch.',
    );
  }

  return null;
}

function validateScheduleEvent(event: ScheduleEvent): TimelineFailure | null {
  const start = parseUtcTimestampMs(event.startUtc);
  const end = parseUtcTimestampMs(event.endUtc);

  if (start === null || end === null || start >= end) {
    return failure(
      'error',
      'malformed-schedule-event',
      `Schedule event ${event.eventId} has an invalid UTC interval.`,
    );
  }

  if (
    !event.source ||
    (event.source.type !== 'playlist' && event.source.type !== 'dynamic-program')
  ) {
    return failure(
      'error',
      'malformed-schedule-event',
      `Schedule event ${event.eventId} has an invalid source.`,
    );
  }

  if (event.source.type === 'playlist') {
    if (
      typeof event.source.playlistId !== 'string' ||
      event.source.playlistId.trim() === '' ||
      typeof event.source.playlistVersionId !== 'string' ||
      event.source.playlistVersionId.trim() === ''
    ) {
      return failure(
        'error',
        'malformed-schedule-event',
        `Schedule event ${event.eventId} has an invalid playlist source.`,
      );
    }
  } else if (
    typeof event.source.programDefinitionId !== 'string' ||
    event.source.programDefinitionId.trim() === ''
  ) {
    return failure(
      'error',
      'malformed-schedule-event',
      `Schedule event ${event.eventId} has an invalid dynamic-program source.`,
    );
  }

  return null;
}

/** Validate and sort a schedule once per events array (identical checks/order). */
function prepareSchedule(events: readonly ScheduleEvent[]): PreparedSchedule {
  const cached = preparedSchedules.get(events);
  if (cached) return cached;

  let prepared: PreparedSchedule | null = null;
  for (const event of events) {
    const invalid = validateScheduleEvent(event);
    if (invalid) {
      prepared = { status: 'error', failure: invalid };
      break;
    }
  }

  if (!prepared) {
    const parsed = events.map((event) => ({
      event,
      startUtcMs: parseUtcTimestampMs(event.startUtc)!,
      endUtcMs: parseUtcTimestampMs(event.endUtc)!,
    }));
    // Array.prototype.sort is stable, so this matches sorting the events
    // with the same start/end comparator.
    const sorted = [...parsed].sort((left, right) => {
      const startDelta = left.startUtcMs - right.startUtcMs;
      if (startDelta !== 0) {
        return startDelta;
      }

      return left.endUtcMs - right.endUtcMs;
    });

    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].startUtcMs < sorted[index - 1].endUtcMs) {
        prepared = {
          status: 'error',
          failure: failure(
            'error',
            'schedule-overlap',
            'Malformed schedule data: schedule events overlap.',
          ),
        };
        break;
      }
    }

    prepared ??= { status: 'ok', events: parsed };
  }

  preparedSchedules.set(events, prepared);
  return prepared;
}

function resolveActiveScheduleEvent(
  events: readonly ScheduleEvent[],
  nowUtcMs: number,
): ActiveEventResolution {
  const prepared = prepareSchedule(events);
  if (prepared.status === 'error') {
    return prepared;
  }

  const active = prepared.events.filter(
    (entry) => entry.startUtcMs <= nowUtcMs && nowUtcMs < entry.endUtcMs,
  );

  if (active.length === 0) {
    return { status: 'none' };
  }

  if (active.length > 1) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'schedule-overlap',
        'Malformed schedule data: multiple events are active at the same UTC instant.',
      ),
    };
  }

  return { status: 'ok', event: active[0].event };
}

function resolvePlaylistSource(
  versionId: string,
  playlistVersions: TimelineInput['playlistVersions'],
  scheduleEvent: ScheduleEvent,
  station: Station,
): SourceResolution {
  const version = playlistVersions[versionId];

  if (!version) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'playlist-version-unavailable',
        `Scheduled playlist version is unavailable: ${versionId}`,
      ),
    };
  }

  if (!isValidVersionCached(version) || version.versionId !== versionId) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'invalid-playlist-version',
        `Playlist version is invalid for scheduled playback: ${versionId}`,
      ),
    };
  }

  if (
    scheduleEvent.source.type === 'playlist' &&
    version.playlistId !== scheduleEvent.source.playlistId
  ) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'invalid-playlist-version',
        `Scheduled playlist version does not match event playlist: ${versionId}`,
      ),
    };
  }

  const occurrenceStartUtcMs = parseUtcTimestampMs(scheduleEvent.startUtc)!;
  const keepsListedOrder =
    scheduleEvent.source.type === 'playlist' && scheduleEvent.source.playbackOrder === 'listed';
  const seed = buildScheduledPlaylistPermutationSeed(
    station.stationId,
    version.versionId,
    scheduleEvent.eventId,
    occurrenceStartUtcMs,
  );
  // A listed order is a finished program; nothing is added to it.
  const playbackTracks = keepsListedOrder
    ? version.tracks
    : addJingles(shuffleForAirCached(version.tracks, seed), station.jingles, seed);

  return {
    status: 'ok',
    source: {
      kind: 'playlist',
      sourceStartUtcMs: occurrenceStartUtcMs,
      sourceEndUtcMs: parseUtcTimestampMs(scheduleEvent.endUtc)!,
      tracks: playbackTracks,
      playlistId: version.playlistId,
      playlistVersionId: version.versionId,
      scheduleEventId: scheduleEvent.eventId,
      programTitle: scheduleEvent.title,
    },
  };
}

function findLatestEndedEvent(
  nowUtcMs: number,
  events: readonly ScheduleEvent[],
): { event: ScheduleEvent; endUtcMs: number } | null {
  let latestEvent: ScheduleEvent | null = null;
  let latestEndUtcMs: number | null = null;

  for (const event of events) {
    const endUtcMs = parseUtcTimestampMs(event.endUtc);

    if (endUtcMs === null || endUtcMs > nowUtcMs) {
      continue;
    }

    if (latestEndUtcMs === null || endUtcMs > latestEndUtcMs) {
      latestEndUtcMs = endUtcMs;
      latestEvent = event;
    }
  }

  return latestEvent && latestEndUtcMs !== null
    ? { event: latestEvent, endUtcMs: latestEndUtcMs }
    : null;
}

function resolvePreviousScheduledFinalTrackId(
  nowUtcMs: number,
  input: TimelineInput,
): string | null {
  const latest = findLatestEndedEvent(nowUtcMs, input.scheduleEvents);
  if (!latest || !input.station) {
    return null;
  }
  const { event: latestEvent, endUtcMs: latestEndUtcMs } = latest;

  const previousNowUtcMs = latestEndUtcMs - 1;
  const sourceResolution =
    latestEvent.source.type === 'playlist'
      ? resolvePlaylistSource(
          latestEvent.source.playlistVersionId,
          input.playlistVersions,
          latestEvent,
          input.station,
        )
      : resolveDynamicSource(latestEvent, input.dynamicOccurrences);

  if (sourceResolution.status === 'error') {
    return null;
  }

  const source = sourceResolution.source;
  const totalDurationMs = playlistDurationMs(source.tracks);

  if (!Number.isFinite(totalDurationMs) || totalDurationMs <= 0) {
    return null;
  }

  const positionMs = floorMod(previousNowUtcMs - source.sourceStartUtcMs, totalDurationMs);
  const located = locateTrackAtPosition(source.tracks, positionMs);
  return located?.track.trackId ?? null;
}

function resolveDynamicSource(
  scheduleEvent: ScheduleEvent,
  dynamicOccurrences: TimelineInput['dynamicOccurrences'],
): SourceResolution {
  const occurrences = Object.values(dynamicOccurrences).filter(
    (occurrence): occurrence is DynamicProgramOccurrence =>
      !!occurrence &&
      typeof occurrence === 'object' &&
      (occurrence as Partial<DynamicProgramOccurrence>).scheduleEventId === scheduleEvent.eventId,
  );

  if (occurrences.length === 0) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'dynamic-occurrence-unavailable',
        `Dynamic program occurrence is unavailable for event ${scheduleEvent.eventId}.`,
      ),
    };
  }

  if (occurrences.length > 1) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'invalid-dynamic-occurrence',
        `Multiple dynamic program occurrences reference event ${scheduleEvent.eventId}.`,
      ),
    };
  }

  const occurrence = occurrences[0];

  if (!isValidOccurrenceCached(occurrence)) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'invalid-dynamic-occurrence',
        `Dynamic program occurrence is malformed for event ${scheduleEvent.eventId}.`,
      ),
    };
  }

  const eventStart = parseUtcTimestampMs(scheduleEvent.startUtc)!;
  const eventEnd = parseUtcTimestampMs(scheduleEvent.endUtc)!;
  const occurrenceStart = parseUtcTimestampMs(occurrence.startUtc);
  const occurrenceEnd = parseUtcTimestampMs(occurrence.endUtc);

  if (
    occurrenceStart !== eventStart ||
    occurrenceEnd !== eventEnd ||
    occurrence.tracks.length === 0 ||
    (scheduleEvent.source.type === 'dynamic-program' &&
      occurrence.programDefinitionId !== scheduleEvent.source.programDefinitionId)
  ) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'invalid-dynamic-occurrence',
        `Dynamic program occurrence does not match event ${scheduleEvent.eventId}.`,
      ),
    };
  }

  return {
    status: 'ok',
    source: {
      kind: 'dynamic-occurrence',
      sourceStartUtcMs: occurrenceStart,
      sourceEndUtcMs: occurrenceEnd,
      tracks: occurrence.tracks,
      dynamicOccurrenceId: occurrence.occurrenceId,
      scheduleEventId: scheduleEvent.eventId,
      programTitle: scheduleEvent.title,
    },
  };
}

function resolveDefaultSource(
  nowUtcMs: number,
  station: Station,
  input: TimelineInput,
): SourceResolution {
  const versionId = station.defaultRotationPlaylistVersionId;
  const version = input.playlistVersions[versionId];

  if (!version) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'no-default-playlist-version',
        `Default rotation playlist version is unavailable: ${versionId}`,
      ),
    };
  }

  if (!isValidVersionCached(version) || version.versionId !== versionId) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'invalid-playlist-version',
        `Default rotation playlist version is invalid: ${versionId}`,
      ),
    };
  }

  if (version.playlistId !== station.defaultRotationPlaylistId) {
    return {
      status: 'error',
      failure: failure(
        'error',
        'invalid-playlist-version',
        `Default rotation playlist version does not match station playlist: ${versionId}`,
      ),
    };
  }

  const sessionBoundaryUtcMs = resolveAutoDjSessionBoundaryUtcMs(
    nowUtcMs,
    parseUtcTimestampMs(station.stationEpochUtc)!,
    input.scheduleEvents,
  );
  const seed = buildAutoDjSessionPermutationSeed(
    station.stationId,
    version.versionId,
    sessionBoundaryUtcMs,
  );
  const basePlaybackTracks = shuffleForAirCached(version.tracks, seed);
  const previousTrackId = resolvePreviousScheduledFinalTrackId(nowUtcMs, input);
  const playbackTracks = addJingles(
    avoidImmediateTrackRepeatCached(basePlaybackTracks, previousTrackId),
    station.jingles,
    seed,
  );

  return {
    status: 'ok',
    source: {
      kind: 'playlist',
      sourceStartUtcMs: sessionBoundaryUtcMs,
      sourceEndUtcMs: undefined,
      tracks: playbackTracks,
      playlistId: version.playlistId,
      playlistVersionId: version.versionId,
    },
  };
}

function resolveActiveSource(nowUtcMs: number, input: TimelineInput): SourceResolution {
  const stationError = validateStationConfig(input.station);
  if (stationError) {
    return { status: 'error', failure: stationError };
  }

  const station = input.station!;
  const eventResolution = resolveActiveScheduleEvent(input.scheduleEvents, nowUtcMs);

  if (eventResolution.status === 'error') {
    return { status: 'error', failure: eventResolution.failure };
  }

  if (eventResolution.status === 'ok') {
    const event = eventResolution.event;
    const scheduled =
      event.source.type === 'playlist'
        ? resolvePlaylistSource(
            event.source.playlistVersionId,
            input.playlistVersions,
            event,
            station,
          )
        : resolveDynamicSource(event, input.dynamicOccurrences);
    if (scheduled.status === 'ok') return scheduled;

    // A program without a usable lineup must not silence the station. The
    // default rotation continues; its failure is reported only if both fail.
    const fallback = resolveDefaultSource(nowUtcMs, station, input);
    return fallback.status === 'ok' ? fallback : scheduled;
  }

  return resolveDefaultSource(nowUtcMs, station, input);
}

function buildLiveState(source: PlaybackSourceTimeline, nowUtcMs: number): TimelineResult {
  const totalDurationMs = playlistDurationMs(source.tracks);

  if (!Number.isFinite(totalDurationMs) || totalDurationMs <= 0) {
    return {
      status: 'error',
      code: 'invalid-playlist-version',
      message: 'Playback source has no valid playable duration.',
    };
  }

  const elapsedWithinSourceMs = nowUtcMs - source.sourceStartUtcMs;
  const loopIndex = Math.floor(elapsedWithinSourceMs / totalDurationMs);
  const positionMs = floorMod(elapsedWithinSourceMs, totalDurationMs);
  const located = locateTrackAtPosition(source.tracks, positionMs);

  if (!located) {
    return {
      status: 'error',
      code: 'invalid-playlist-version',
      message: 'Unable to locate a playable track in the playback source.',
    };
  }

  const cycleStartUtcMs = source.sourceStartUtcMs + loopIndex * totalDurationMs;
  const trackStartUtcMs = cycleStartUtcMs + located.trackStartWithinSourceMs;
  const trackEndUtcMs = cycleStartUtcMs + located.trackEndWithinSourceMs;
  const nextTransitionUtcMs =
    source.sourceEndUtcMs === undefined
      ? trackEndUtcMs
      : Math.min(trackEndUtcMs, source.sourceEndUtcMs);

  const live: LiveState = {
    mode: source.sourceEndUtcMs === undefined ? 'default-rotation' : 'scheduled',
    trackId: located.track.trackId,
    offsetMs: positionMs - located.trackStartWithinSourceMs,
    sourceStartUtcMs: source.sourceStartUtcMs,
    sourceEndUtcMs: source.sourceEndUtcMs,
    scheduleEventId: source.scheduleEventId,
    playlistVersionId: source.playlistVersionId,
    dynamicOccurrenceId: source.dynamicOccurrenceId,
    playlistId: source.playlistId,
    programTitle: source.programTitle,
    trackIndex: located.trackIndex,
    trackStartUtcMs,
    trackEndUtcMs,
    nextTransitionUtcMs,
  };

  return { status: 'ready', live };
}

export function resolveLiveState(nowUtcMs: number, input: TimelineInput): TimelineResult {
  if (!Number.isFinite(nowUtcMs) || !Number.isInteger(nowUtcMs)) {
    return {
      status: 'error',
      code: 'malformed-station-config',
      message: 'nowUtcMs must be a finite integer UTC timestamp.',
    };
  }

  const source = resolveActiveSource(nowUtcMs, input);
  return source.status === 'error' ? source.failure : buildLiveState(source.source, nowUtcMs);
}

/**
 * Expose the deterministic playback order for the currently active source
 * without mutating the canonical timeline. Playback fallback uses this to
 * advance forward from the current track; timeline offsets remain unchanged.
 */
export function resolvePlaybackTrackOrder(
  nowUtcMs: number,
  input: TimelineInput,
): PlaybackTrackOrderResult {
  if (!Number.isFinite(nowUtcMs) || !Number.isInteger(nowUtcMs)) {
    return {
      status: 'error',
      code: 'malformed-station-config',
      message: 'nowUtcMs must be a finite integer UTC timestamp.',
    };
  }

  const sourceResolution = resolveActiveSource(nowUtcMs, input);
  if (sourceResolution.status === 'error') {
    return sourceResolution.failure;
  }

  const source = sourceResolution.source;
  const totalDurationMs = playlistDurationMs(source.tracks);

  if (!Number.isFinite(totalDurationMs) || totalDurationMs <= 0) {
    return {
      status: 'error',
      code: 'invalid-playlist-version',
      message: 'Playback source has no valid playable duration.',
    };
  }

  const elapsedWithinSourceMs = nowUtcMs - source.sourceStartUtcMs;
  const currentLoopIndex = Math.floor(elapsedWithinSourceMs / totalDurationMs);
  const positionMs = floorMod(elapsedWithinSourceMs, totalDurationMs);
  const located = locateTrackAtPosition(source.tracks, positionMs);

  if (!located) {
    return {
      status: 'error',
      code: 'invalid-playlist-version',
      message: 'Unable to locate a playable track in the playback source.',
    };
  }

  return {
    status: 'ready',
    order: {
      source,
      tracks: source.tracks,
      currentIndex: located.trackIndex,
      currentLoopIndex,
      totalDurationMs,
    },
  };
}

export function getCurrentScheduleEvent(
  nowUtcMs: number,
  input: TimelineInput,
): ScheduleEvent | null {
  const resolution = resolveActiveScheduleEvent(input.scheduleEvents, nowUtcMs);
  return resolution.status === 'ok' ? resolution.event : null;
}

/** The next program start or end after `nowUtcMs`; the source can change there. */
function nextScheduleBoundaryUtcMs(nowUtcMs: number, events: readonly ScheduleEvent[]): number {
  const prepared = prepareSchedule(events);
  if (prepared.status === 'error') return Number.POSITIVE_INFINITY;
  let boundary = Number.POSITIVE_INFINITY;
  for (const { startUtcMs, endUtcMs } of prepared.events) {
    if (startUtcMs > nowUtcMs) boundary = Math.min(boundary, startUtcMs);
    if (endUtcMs > nowUtcMs) boundary = Math.min(boundary, endUtcMs);
  }
  return boundary;
}

export function getUpcomingTracks(
  nowUtcMs: number,
  count: number,
  input: TimelineInput,
): UpcomingResult {
  if (!Number.isFinite(nowUtcMs) || !Number.isInteger(nowUtcMs)) {
    return {
      status: 'error',
      code: 'malformed-station-config',
      message: 'nowUtcMs must be a finite integer UTC timestamp.',
    };
  }

  if (!Number.isInteger(count) || count < 0) {
    return {
      status: 'error',
      code: 'malformed-station-config',
      message: 'Upcoming track count must be a non-negative integer.',
    };
  }

  const tracks: UpcomingTrack[] = [];
  if (count === 0) return { status: 'ready', tracks };

  let current = resolveLiveState(nowUtcMs, input);
  let cursorUtcMs = nowUtcMs;
  let iterations = 0;

  while (tracks.length < count) {
    if (current.status !== 'ready') return current;

    iterations += 1;
    if (iterations > Math.max(count * 2 + 100, 1000)) {
      return {
        status: 'error',
        code: 'invalid-playlist-version',
        message: 'Upcoming timeline traversal did not converge.',
      };
    }

    // A program start or end cuts the current track short.
    cursorUtcMs = Math.min(
      current.live.trackEndUtcMs,
      nextScheduleBoundaryUtcMs(cursorUtcMs, input.scheduleEvents),
    );
    const next = resolveLiveState(cursorUtcMs, input);
    if (next.status !== 'ready') return next;

    const { live } = next;
    // The default rotation goes on through a program without a lineup.
    const isSameTrack =
      live.trackStartUtcMs === current.live.trackStartUtcMs &&
      live.trackId === current.live.trackId;
    if (!isSameTrack) {
      tracks.push({
        trackId: live.trackId,
        durationMs: live.trackEndUtcMs - live.trackStartUtcMs,
        expectedStartUtcMs: cursorUtcMs,
        mode: live.mode,
        scheduleEventId: live.scheduleEventId,
        playlistVersionId: live.playlistVersionId,
        dynamicOccurrenceId: live.dynamicOccurrenceId,
        programTitle: live.programTitle,
      });
    }
    current = next;
  }

  return { status: 'ready', tracks };
}

/**
 * Tracks that played before `beforeUtcMs` (the start of the current track),
 * newest first. The history is calculated, not recorded. It therefore stops
 * where the data in use may differ from what was on air: at a later change
 * of the station or program, or where an earlier playlist is not loaded.
 */
export function getRecentTracks(
  beforeUtcMs: number,
  count: number,
  input: TimelineInput,
): RecentTrack[] {
  const { station } = input;
  const tracks: RecentTrack[] = [];
  if (!station || !Number.isInteger(beforeUtcMs)) return tracks;

  const knownSinceUtcMs = Math.max(
    parseUtcTimestampMs(station.stationEpochUtc) ?? Number.POSITIVE_INFINITY,
    parseUtcTimestampMs(station.updatedAt) ?? Number.POSITIVE_INFINITY,
  );
  let cursorUtcMs = beforeUtcMs;

  while (tracks.length < count) {
    const atUtcMs = cursorUtcMs - 1;
    const result = resolveLiveState(atUtcMs, input);
    if (result.status !== 'ready') break;
    const { live } = result;
    const event = getCurrentScheduleEvent(atUtcMs, input);
    if (event && live.scheduleEventId !== event.eventId) break;

    // The order after a program depends on that program's last track.
    const basis = event ?? findLatestEndedEvent(atUtcMs, input.scheduleEvents)?.event;
    if (
      basis?.source.type === 'playlist' &&
      !input.playlistVersions[basis.source.playlistVersionId]
    ) {
      break;
    }

    const changedUtcMs = basis ? (parseUtcTimestampMs(basis.updatedAt) ?? 0) : 0;
    if (live.trackStartUtcMs < Math.max(knownSinceUtcMs, changedUtcMs)) break;

    tracks.push({
      trackId: live.trackId,
      startedUtcMs: live.trackStartUtcMs,
      programTitle: live.programTitle,
    });
    cursorUtcMs = live.trackStartUtcMs;
  }

  return tracks;
}
