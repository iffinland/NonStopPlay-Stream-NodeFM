/* ============================================================
 * NodeFM Station — Schedule Publication
 *
 * Turns schedule records into QDN resources and publishes them, one by one
 * or as one coordinated batch. Holds no state: the store decides what
 * changes after a confirmed result.
 * ============================================================ */

import type {
  DynamicProgramDefinition,
  DynamicProgramOccurrence,
  ScheduleEvent,
  ScheduleRecurrence,
  Track,
} from '../../../types/domain';
import {
  removeStationResource,
  publishMultipleResources,
  publishResource,
  qdnJsonPublishFileName,
  type PublishMultipleResource,
} from '../../../qortium/qdn';
import {
  generateRequestShowOccurrence,
  getRequestShowOccurrenceQdnIdentifier,
} from '../../dynamic-programs/request-show/requestShowService';
import type { RankedLikedTrack } from '../../likes/services/likeService';
import {
  SCHEDULE_QDN_SERVICE,
  assertValidScheduleEvent,
  getScheduleEventQdnIdentifier,
  getScheduleRecurrenceQdnIdentifier,
  serializeScheduleEventForQdn,
  serializeScheduleRecurrenceForQdn,
  validateScheduleRecurrence,
} from './scheduleService';
import { utf8ToBase64 } from '../../../utils/base64';

export function scheduleEventPublishResource(
  event: ScheduleEvent,
  ownerName: string,
): PublishMultipleResource {
  assertValidScheduleEvent(event);
  const json = serializeScheduleEventForQdn(event);
  const identifier = getScheduleEventQdnIdentifier(event.eventId);

  return {
    service: SCHEDULE_QDN_SERVICE,
    name: ownerName,
    identifier,
    bytesBase64: utf8ToBase64(json),
    fileName: qdnJsonPublishFileName(identifier),
    mimeType: 'application/json',
    title: event.title,
  };
}

export async function persistScheduleEvent(event: ScheduleEvent, ownerName: string): Promise<void> {
  await publishResource(scheduleEventPublishResource(event, ownerName));
}

export function scheduleRecurrencePublishResource(
  recurrence: ScheduleRecurrence,
  ownerName: string,
): PublishMultipleResource {
  const validation = validateScheduleRecurrence(recurrence);
  if (!validation.ok) {
    throw new Error(validation.errors[0]);
  }

  const json = serializeScheduleRecurrenceForQdn(recurrence);
  const identifier = getScheduleRecurrenceQdnIdentifier(recurrence.recurrenceId);

  return {
    service: SCHEDULE_QDN_SERVICE,
    name: ownerName,
    identifier,
    bytesBase64: utf8ToBase64(json),
    fileName: qdnJsonPublishFileName(identifier),
    mimeType: 'application/json',
    title: recurrence.title,
  };
}

export async function persistScheduleRecurrence(
  recurrence: ScheduleRecurrence,
  ownerName: string,
): Promise<void> {
  await publishResource(scheduleRecurrencePublishResource(recurrence, ownerName));
}

export async function persistScheduleDelete(identifier: string, ownerName: string): Promise<void> {
  const result = (await removeStationResource({
    service: SCHEDULE_QDN_SERVICE,
    name: ownerName,
    identifier,
  })) as { accepted?: boolean };

  if (result?.accepted !== true) {
    throw new Error('QDN delete was not accepted.');
  }
}

// ── Coordinated multi-resource event publication ─────────────────

export type ScheduleBatchFailure = {
  eventId: string;
  identifier: string;
  error: string;
};

export type ScheduleEventBatchResult = {
  status: 'all-published' | 'partial' | 'failed';
  publishedEvents: ScheduleEvent[];
  failedEvents: ScheduleEvent[];
  failures: ScheduleBatchFailure[];
};

export type ScheduleRecurrenceApplyResult = {
  recurrence: ScheduleRecurrence;
  created: number;
  updated: number;
  deleted: number;
  deleteFailures: Array<{
    eventId: string;
    identifier: string;
    error: string;
  }>;
  batch: ScheduleEventBatchResult;
  reconciledEvents: ScheduleEvent[];
};

export class ScheduleBatchPartialError extends Error {
  readonly result: ScheduleRecurrenceApplyResult;

  constructor(result: ScheduleRecurrenceApplyResult) {
    const failedCount = result.batch.failedEvents.length;
    const deleteFailureCount = result.deleteFailures.length;
    super(
      failedCount > 0
        ? result.batch.status === 'failed'
          ? `Recurring program event publication failed: ${failedCount} event(s) failed. Retry to publish the missing events.`
          : `Recurring program was partially published: ${failedCount} event(s) failed. Review and retry only the missing events.`
        : deleteFailureCount > 0
          ? `Recurring program event publication succeeded, but ${deleteFailureCount} obsolete event deletion(s) failed. Retry to complete reconciliation.`
          : 'Recurring program event publication failed.',
    );
    this.name = 'ScheduleBatchPartialError';
    this.result = result;
  }
}

export type ScheduleDeleteFailure = {
  eventId: string;
  identifier: string;
  error: string;
};

export type ScheduleRecurrenceDeleteResult = {
  recurrenceId: string;
  status: 'deleted' | 'partial';
  deletedEventIds: string[];
  remainingEventIds: string[];
  failures: ScheduleDeleteFailure[];
  recurrenceDeleteError?: string;
};

export class ScheduleRecurrenceDeletePartialError extends Error {
  readonly result: ScheduleRecurrenceDeleteResult;

  constructor(result: ScheduleRecurrenceDeleteResult) {
    const remaining = result.remainingEventIds;
    const failed = result.failures.length;
    const detail = result.recurrenceDeleteError
      ? `Recurring program cleanup partially completed, but the recurrence intent could not be deleted${
          remaining.length > 0 ? `; remaining events: ${remaining.join(', ')}` : ''
        }.`
      : `Recurring program cleanup is incomplete: ${failed} event deletion(s) failed${
          remaining.length > 0 ? `; remaining events: ${remaining.join(', ')}` : ''
        }. Retry to continue cleanup.`;

    super(detail);
    this.name = 'ScheduleRecurrenceDeletePartialError';
    this.result = result;
  }
}

export class ScheduleEventMaterializationError extends Error {
  readonly event: ScheduleEvent;
  readonly cause: unknown;

  constructor(event: ScheduleEvent, cause: unknown) {
    super(
      `Schedule event was published, but Request Show occurrence publication failed: ${
        cause instanceof Error ? cause.message : 'Unknown error'
      }. The event remains visible as ${event.eventId} and can be retried without creating a duplicate.`,
    );
    this.name = 'ScheduleEventMaterializationError';
    this.event = event;
    this.cause = cause;
  }
}

export async function publishScheduleEventBatch(
  events: readonly ScheduleEvent[],
  ownerName: string,
  extraResources: readonly PublishMultipleResource[] = [],
): Promise<
  ScheduleEventBatchResult & {
    extraPublishedIdentifiers: string[];
    extraFailures: Array<{
      error: string;
      resource: {
        identifier: string | null;
        name: string;
        service: string;
      };
    }>;
  }
> {
  if (events.length === 0) {
    return {
      status: 'all-published',
      publishedEvents: [],
      failedEvents: [],
      failures: [],
      extraPublishedIdentifiers: [],
      extraFailures: [],
    };
  }

  const resources = events.map((event) => scheduleEventPublishResource(event, ownerName));
  const allResources = [...extraResources, ...resources];
  let response: Awaited<ReturnType<typeof publishMultipleResources>>;
  try {
    response = await publishMultipleResources(allResources);
  } catch (error) {
    return {
      status: 'failed',
      publishedEvents: [],
      failedEvents: [...events],
      failures: events.map((event) => ({
        eventId: event.eventId,
        identifier: getScheduleEventQdnIdentifier(event.eventId),
        error: error instanceof Error ? error.message : 'QDN batch publication failed.',
      })),
      extraPublishedIdentifiers: [],
      extraFailures: [],
    };
  }

  if (!response.accepted) {
    return {
      status: 'failed',
      publishedEvents: [],
      failedEvents: [...events],
      failures: events.map((event) => ({
        eventId: event.eventId,
        identifier: getScheduleEventQdnIdentifier(event.eventId),
        error: 'QDN batch publication was not accepted.',
      })),
      extraPublishedIdentifiers: [],
      extraFailures: [],
    };
  }

  const publishedByIdentifier = new Set(
    response.published.map((entry) => entry.resource.identifier ?? ''),
  );
  const failureByIdentifier = new Map(
    response.failures.map((entry) => [entry.resource.identifier ?? '', entry.error]),
  );
  const publishedEvents: ScheduleEvent[] = [];
  const failedEvents: ScheduleEvent[] = [];
  const failures: ScheduleBatchFailure[] = [];
  const extraPublishedIdentifiers = extraResources
    .filter((resource) => publishedByIdentifier.has(resource.identifier ?? ''))
    .map((resource) => resource.identifier ?? '');
  const extraFailures = response.failures.filter((entry) =>
    extraResources.some((resource) => resource.identifier === entry.resource.identifier),
  );

  for (const event of events) {
    const identifier = getScheduleEventQdnIdentifier(event.eventId);
    const published = publishedByIdentifier.has(identifier);
    const failure = failureByIdentifier.get(identifier);

    if (published && !failure) {
      publishedEvents.push(event);
    } else {
      failedEvents.push(event);
      failures.push({
        eventId: event.eventId,
        identifier,
        error: failure ?? 'QDN batch publication returned no result for this resource.',
      });
    }
  }

  if (publishedEvents.length === events.length) {
    return {
      status: 'all-published',
      publishedEvents,
      failedEvents,
      failures,
      extraPublishedIdentifiers,
      extraFailures,
    };
  }

  if (publishedEvents.length === 0) {
    return {
      status: 'failed',
      publishedEvents,
      failedEvents,
      failures,
      extraPublishedIdentifiers,
      extraFailures,
    };
  }

  return {
    status: 'partial',
    publishedEvents,
    failedEvents,
    failures,
    extraPublishedIdentifiers,
    extraFailures,
  };
}

/** All data for one program action is prepared before its single Hub approval. */
export type RequestShowPublication = {
  definition: DynamicProgramDefinition;
  tracks: readonly Track[];
  ranking: readonly RankedLikedTrack[];
};

export function plannedLineups(
  events: readonly ScheduleEvent[],
  ownerName: string,
  requestShow?: RequestShowPublication,
) {
  if (!requestShow) {
    if (events.some((event) => event.source.type === 'dynamic-program'))
      throw new Error('Request Show data must be ready before publishing the program.');
    return {
      occurrences: [] as DynamicProgramOccurrence[],
      resources: [] as PublishMultipleResource[],
    };
  }
  const occurrences = events.map((event) => {
    if (
      event.source.type !== 'dynamic-program' ||
      event.source.programDefinitionId !== requestShow.definition.programDefinitionId
    )
      throw new Error('Request Show definition does not match the program.');
    const result = generateRequestShowOccurrence(
      event,
      requestShow.definition,
      requestShow.tracks,
      requestShow.ranking,
      new Date().toISOString(),
    );
    if (!result.ok) throw new Error(result.message);
    return result.occurrence;
  });
  const resources = occurrences.map((occurrence) => ({
    service: 'JSON',
    name: ownerName,
    identifier: getRequestShowOccurrenceQdnIdentifier(occurrence.scheduleEventId),
    bytesBase64: utf8ToBase64(JSON.stringify(occurrence)),
    fileName: 'request-show-lineup.json',
    title: 'Request Show lineup',
  }));
  return { occurrences, resources };
}

export async function publishCompleteProgram(resources: PublishMultipleResource[]) {
  const result = await publishMultipleResources(resources);
  const failures = resources.filter(
    (r) =>
      !result.published.some(
        (entry) =>
          entry.resource.name === r.name &&
          entry.resource.service === r.service &&
          entry.resource.identifier === r.identifier &&
          !!entry.transactionSignature,
      ),
  );
  if (failures.length)
    throw new Error(
      `Program publication was not fully confirmed (${failures.length} of ${resources.length} records). ${result.failures[0]?.error ?? 'Check the saved schedule before publishing again.'}`,
    );
}
