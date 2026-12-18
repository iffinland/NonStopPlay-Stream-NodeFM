/* ============================================================
 * NodeFM Station — Listener activity
 *
 * NodeFM has no server, so it cannot count who listens. It can
 * count the accounts that left a trace on QDN: a Like, a submitted
 * track or a listener playlist. That number tells roughly how many
 * people use the station.
 * ============================================================ */

import type { TrackLikeRecord } from '../likes';
import type { ListenerSubmissionReview } from '../listener-submissions/services/submissionStore';
import type { QdnResourceInfo } from '../../qortium/qdn';

export type ActivityKind = 'like' | 'submission' | 'playlist';

export type ActivityMark = {
  /** The Qortal name of the account. */
  account: string;
  atMs: number;
  kind: ActivityKind;
};

export type ActivityCounts = {
  today: number;
  week: number;
  month: number;
  allTime: number;
  /** Accounts per kind in the last 30 days. */
  monthByKind: Record<ActivityKind, number>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function key(name: string): string {
  return name.trim().toLowerCase();
}

/** Distinct accounts active since local midnight, in 7 days, 30 days and ever. */
export function summarizeListenerActivity(
  marks: readonly ActivityMark[],
  nowMs: number,
  todayStartMs: number,
  excludedAccounts: Iterable<string> = [],
): ActivityCounts {
  const excluded = new Set([...excludedAccounts].map(key));
  const sets = {
    today: new Set<string>(),
    week: new Set<string>(),
    month: new Set<string>(),
    allTime: new Set<string>(),
  };
  const byKind: Record<ActivityKind, Set<string>> = {
    like: new Set(),
    submission: new Set(),
    playlist: new Set(),
  };

  for (const mark of marks) {
    const account = key(mark.account);
    if (!account || excluded.has(account) || mark.atMs > nowMs + DAY_MS) continue;
    sets.allTime.add(account);
    if (mark.atMs >= nowMs - 30 * DAY_MS) {
      sets.month.add(account);
      byKind[mark.kind].add(account);
    }
    if (mark.atMs >= nowMs - 7 * DAY_MS) sets.week.add(account);
    if (mark.atMs >= todayStartMs) sets.today.add(account);
  }

  return {
    today: sets.today.size,
    week: sets.week.size,
    month: sets.month.size,
    allTime: sets.allTime.size,
    monthByKind: {
      like: byKind.like.size,
      submission: byKind.submission.size,
      playlist: byKind.playlist.size,
    },
  };
}

export function likeActivityMarks(records: readonly TrackLikeRecord[]): ActivityMark[] {
  return records.map((record) => ({
    account: record.metadata.publisherName,
    atMs: record.metadata.updated ?? record.metadata.created,
    kind: 'like' as const,
  }));
}

export function submissionActivityMarks(
  reviews: readonly ListenerSubmissionReview[],
): ActivityMark[] {
  return reviews.map((review) => ({
    account: review.metadata.publisherName,
    atMs: review.metadata.created,
    kind: 'submission' as const,
  }));
}

export function playlistActivityMarks(resources: readonly QdnResourceInfo[]): ActivityMark[] {
  return resources.flatMap((resource) => {
    const atMs = resource.updated ?? resource.created;
    return resource.name && atMs
      ? [{ account: resource.name, atMs, kind: 'playlist' as const }]
      : [];
  });
}
