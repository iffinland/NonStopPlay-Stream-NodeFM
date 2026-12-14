/* ============================================================
 * NodeFM Station — Unseen Station Change
 *
 * Every station change republishes its author's whole document, built from
 * the last one the node returned. After the app is reopened, the node may not
 * show the newest document yet, and the next change would then erase it. This
 * marker remembers what must be visible first.
 *
 * Other QDN apps on the same node may share this storage. The marker therefore
 * holds only revisions, never station data: a false one can delay a change for
 * a limited time, but nothing from it is ever published.
 * ============================================================ */

/** A transaction that is still not visible by then is treated as lost. */
export const UNSEEN_WRITE_LIMIT_MS = 2 * 60 * 60_000;

export type UnseenWrite = {
  epoch: number;
  grantId: string;
  /** Record key to the lowest revision the node must show. */
  revisions: Record<string, number>;
};

const storageKey = (station: string, author: string) => `nodefm.unseen-write:${station}:${author}`;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

export function rememberUnseenWrite(station: string, author: string, write: UnseenWrite): void {
  try {
    storage()?.setItem(storageKey(station, author), JSON.stringify({ at: Date.now(), ...write }));
  } catch {
    // Without storage the protection lasts as long as the app stays open.
  }
}

export function forgetUnseenWrite(station: string, author: string): void {
  try {
    storage()?.removeItem(storageKey(station, author));
  } catch {
    // It expires by itself.
  }
}

export function readUnseenWrite(station: string, author: string): UnseenWrite | null {
  try {
    const value = JSON.parse(storage()?.getItem(storageKey(station, author)) ?? 'null') as
      (UnseenWrite & { at: number }) | null;
    const age = Date.now() - Number(value?.at);
    if (!value || !(age >= 0 && age <= UNSEEN_WRITE_LIMIT_MS)) return null;
    if (!Number.isSafeInteger(value.epoch) || typeof value.grantId !== 'string') return null;
    if (!value.revisions || typeof value.revisions !== 'object') return null;
    return value;
  } catch {
    return null;
  }
}
