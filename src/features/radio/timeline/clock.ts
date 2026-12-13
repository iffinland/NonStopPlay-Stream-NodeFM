/* ============================================================
 * NodeFM Station — Radio Timeline Clock
 *
 * Isolated wall-clock access. The timeline engine itself is
 * pure and receives `nowUtcMs` as an explicit argument; this
 * module is the only place in the radio feature that is allowed
 * to read the real wall clock.
 * ============================================================ */

type NowUtcProvider = () => number;

/** Smaller differences are inaudible and could come from the request itself. */
export const CLOCK_TOLERANCE_MS = 5_000;
/** Once correcting, follow the node only when it moved by more than this. */
const CLOCK_ADJUST_MS = 1_000;
/** A slower answer says too little about the exact time. */
const MAX_ROUND_TRIP_MS = 3_000;

let nowUtcProvider: NowUtcProvider | null = null;
let deviceClockErrorMs = 0;

/** Return the current UTC time in milliseconds, corrected for a wrong device clock. */
export function getNowUtcMs(): number {
  return nowUtcProvider ? nowUtcProvider() : Date.now() + deviceClockErrorMs;
}

async function fetchNodeTimestamp(): Promise<number> {
  const response = await fetch('/utils/timestamp');
  if (!response.ok) throw new Error('The node did not return its time.');
  return Number((await response.text()).trim());
}

/**
 * Compare the device clock with the node's network time. A listener whose
 * clock is wrong would otherwise hear another track than everyone else.
 * Without an answer (an older node, a gateway) the device clock is used.
 */
export async function syncClockWithNode(
  readTimestamp: () => Promise<number> = fetchNodeTimestamp,
): Promise<void> {
  const startedAt = Date.now();
  const nodeMs = await readTimestamp().catch(() => NaN);
  const roundTripMs = Date.now() - startedAt;
  if (!Number.isFinite(nodeMs) || nodeMs <= 0) return;
  if (roundTripMs < 0 || roundTripMs > MAX_ROUND_TRIP_MS) return;

  const errorMs = Math.round(nodeMs - (startedAt + roundTripMs / 2));
  if (Math.abs(errorMs) <= CLOCK_TOLERANCE_MS) {
    deviceClockErrorMs = 0;
  } else if (Math.abs(errorMs - deviceClockErrorMs) > CLOCK_ADJUST_MS) {
    deviceClockErrorMs = errorMs;
  }
}

/** Replace the clock for deterministic tests; null restores the device clock. */
export function setNowUtcMsProviderForTests(provider: NowUtcProvider | null): void {
  nowUtcProvider = provider;
  deviceClockErrorMs = 0;
}
