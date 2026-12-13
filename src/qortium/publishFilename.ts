/* ============================================================
 * NodeFM Station — QDN Publish Filename Contract
 *
 * NodeFM publishes browser File objects under their original name,
 * including every Unicode character; Qortal Core accepts it. Only names
 * with a path or control characters are refused, because a published
 * filename must be a single leaf name.
 * ============================================================ */

export type QdnPublishFilename = {
  /** The original user-visible filename, NFC-normalized and trimmed. */
  display: string;
  /** The filename that is published. */
  staged: string;
};

const WINDOWS_DRIVE_PATH = /^[a-z]:[\\/]/i;

function hasControlOrDel(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);

    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }

  return false;
}

function assertSafeFilenameInput(filename: string): void {
  if (
    filename === '.' ||
    filename === '..' ||
    filename.startsWith('/') ||
    filename.startsWith('\\') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('\u0000') ||
    hasControlOrDel(filename) ||
    WINDOWS_DRIVE_PATH.test(filename)
  ) {
    throw new Error(`Unsafe QDN publish filename: ${filename}`);
  }
}

/**
 * Resolve the filename NodeFM stages and publishes.
 *
 * The original name is preserved after NFC normalization and trimming,
 * including every Unicode character. Unsafe path/control input is
 * rejected instead of silently rewritten.
 */
export function resolveQdnPublishFilename(
  value: string | undefined,
  fallback = 'qdn-resource',
): QdnPublishFilename {
  const rawDisplay = (value ?? '').trim();

  if (!rawDisplay) {
    return { display: fallback, staged: fallback };
  }

  const display = rawDisplay.normalize('NFC');

  assertSafeFilenameInput(display);

  return { display, staged: display };
}

/** True when the filename can be staged and published without rewriting. */
export function isQdnPublishFilenameSafe(value: string): boolean {
  if (!value.trim()) {
    return false;
  }

  return resolveQdnPublishFilename(value).staged === value.trim();
}
