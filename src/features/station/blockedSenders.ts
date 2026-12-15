/* ============================================================
 * NodeFM Station — Blocked Senders
 *
 * The station owner or an administrator can block an account. The station
 * then ignores that account's track and playlist submissions and its Likes.
 * Blocking is by wallet address, so a new name on the same account is
 * blocked too. Qortal cannot stop anyone from publishing; NodeFM only
 * stops reading what a blocked account publishes.
 * ============================================================ */

import type { BlockedSender, Station } from '../../types/domain';

export const BLOCKED_SENDER_MESSAGE = 'This station does not accept submissions from your account.';
export const BLOCKED_LIKE_MESSAGE = 'This station does not count Likes from your account.';

function normalizeAddress(address: string): string {
  return address.trim();
}

export function getBlockedAddressSet(station: Station | null | undefined): Set<string> {
  return new Set((station?.blockedSenders ?? []).map((sender) => normalizeAddress(sender.address)));
}

export function isSenderBlocked(
  station: Station | null | undefined,
  address: string | null | undefined,
): boolean {
  if (!address) return false;
  return getBlockedAddressSet(station).has(normalizeAddress(address));
}

/** The list with this account added; an account already listed keeps its entry. */
export function addBlockedSender(
  list: readonly BlockedSender[],
  sender: { address: string; name?: string },
  blockedAt: string,
): BlockedSender[] {
  const address = normalizeAddress(sender.address);
  if (list.some((entry) => normalizeAddress(entry.address) === address)) return [...list];
  const name = sender.name?.trim();
  return [...list, { address, ...(name ? { name } : {}), blockedAt }];
}

export function removeBlockedSender(
  list: readonly BlockedSender[],
  address: string,
): BlockedSender[] {
  const target = normalizeAddress(address);
  return list.filter((entry) => normalizeAddress(entry.address) !== target);
}

/**
 * Pending reviews from blocked accounts leave the review list; decided ones
 * stay as history. `hidden` is how many pending ones were left out.
 */
export function withoutBlockedPending<T extends { status: string }>(
  reviews: readonly T[],
  isBlocked: (address: string) => boolean,
  addressOf: (review: T) => string,
): { visible: T[]; hidden: number } {
  const visible = reviews.filter(
    (review) => !(review.status === 'PENDING' && isBlocked(addressOf(review))),
  );
  return { visible, hidden: reviews.length - visible.length };
}
