/* ============================================================
 * NodeFM Station — Complete QDN Searches
 *
 * Searches across all publishers (likes, submissions, listener playlists)
 * grow without a natural limit. One fixed-size search would silently hide
 * the newest records once the limit is reached, so these reads go page by
 * page and say so when they could not reach the end.
 * ============================================================ */

import { searchQdnResources, type QdnResourceInfo, type QdnSearchParams } from './qdn';

const PAGE_SIZE = 500;
const MAX_RESULTS = 10_000;

export type CompleteQdnSearch = {
  results: QdnResourceInfo[];
  /** False when more records may exist than the ones returned. */
  complete: boolean;
};

export async function searchAllQdnResources(
  params: Omit<QdnSearchParams, 'limit' | 'offset'>,
): Promise<CompleteQdnSearch> {
  const results: QdnResourceInfo[] = [];
  const seen = new Set<string>();

  for (let offset = 0; offset < MAX_RESULTS; offset += PAGE_SIZE) {
    let page: QdnResourceInfo[];
    try {
      page = await searchQdnResources({ ...params, limit: PAGE_SIZE, offset });
    } catch (error) {
      // The first page decides whether the search works at all. A later
      // failure keeps what is already known and marks it incomplete.
      if (offset === 0) throw error;
      return { results, complete: false };
    }

    let added = 0;
    for (const row of page) {
      const key = `${row.service}\u0000${row.name}\u0000${row.identifier ?? ''}`;
      // Rows without an identifier are kept: callers report them.
      if (row.identifier && seen.has(key)) continue;
      seen.add(key);
      results.push(row);
      added += 1;
    }

    if (page.length < PAGE_SIZE) return { results, complete: true };
    // A node that ignores `offset` would repeat the first page forever.
    if (added === 0) return { results, complete: false };
  }

  return { results, complete: false };
}
