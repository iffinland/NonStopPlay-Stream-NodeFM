/* ============================================================
 * NodeFM Station — Bounded Concurrent Mapping
 *
 * Small shared helper for parallelizing independent async work without
 * firing every request at once. Preserves input order and stops short of
 * Promise.allSettled so callers can still keep structured error handling.
 * ============================================================ */

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const safeConcurrency = Math.max(1, Math.floor(concurrency));
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index], index);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(safeConcurrency, items.length) }, () => worker()),
  );

  return results;
}

/** Parallel reads of small QDN records; the node answers these quickly. */
export const RECORD_READ_CONCURRENCY = 8;

/**
 * Read many records at once, then let the caller walk through them in its own
 * order. The returned function gives the value for a key or throws exactly
 * the error its read failed with, so per-record error handling stays the same
 * as with one read after another.
 */
export async function readAhead<R>(
  keys: Iterable<string>,
  read: (key: string) => Promise<R>,
  concurrency = RECORD_READ_CONCURRENCY,
): Promise<(key: string) => R> {
  const unique = [...new Set(keys)];
  const outcomes = new Map<string, { ok: true; value: R } | { ok: false; error: unknown }>();

  await mapWithConcurrency(unique, concurrency, async (key) => {
    try {
      outcomes.set(key, { ok: true, value: await read(key) });
    } catch (error) {
      outcomes.set(key, { ok: false, error });
    }
  });

  return (key) => {
    const outcome = outcomes.get(key);
    if (!outcome) throw new Error(`Record was not requested: ${key}`);
    if (!outcome.ok) throw outcome.error;
    return outcome.value;
  };
}
