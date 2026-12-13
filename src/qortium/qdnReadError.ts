/* ============================================================
 * NodeFM Station — QDN Read Error Classification
 *
 * QDN reads can fail for materially different reasons:
 *   - confirmed absence (a tombstone / not-published resource);
 *   - transient or transport unavailability;
 *   - a returned payload that is malformed.
 *
 * Store/reconstruction code must not collapse those cases. This
 * module keeps that classification in one place so consumers can
 * use structured evidence instead of broad error-string matching.
 * ============================================================ */

export type QdnResourceReadErrorCode = 'NOT_FOUND' | 'BLOCKED' | 'UNAVAILABLE' | 'MALFORMED';

/**
 * Core answers every failed resource read with code 1401 and HTTP 404,
 * including "Data unavailable. Please try again later." The code alone is
 * therefore no evidence of absence; only the messages below are.
 */
export const QDN_FILE_NOT_FOUND_ERROR = 1401;

export class QdnResourceReadError extends Error {
  readonly code: QdnResourceReadErrorCode;
  readonly cause: unknown;

  constructor(code: QdnResourceReadErrorCode, detail: string, cause?: unknown) {
    super(detail);
    this.name = 'QdnResourceReadError';
    this.code = code;
    this.cause = cause;
  }
}

/** Core messages that really mean "this resource does not exist". */
const CORE_ABSENCE_MESSAGE =
  /couldn't find PUT transaction|\bno file exists\b|\bfile not found\b|\bnot published\b/i;
/** The node's operator blocks this publisher, so a retry cannot succeed. */
const CORE_BLOCKED_MESSAGE = /\bname is blocked\b/i;

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return isRecord(error) && typeof error.message === 'string' ? error.message : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function numericErrorCode(value: unknown): number | null {
  if (isRecord(value)) {
    const error = value.error;

    if (typeof error === 'number' && Number.isInteger(error)) {
      return error;
    }

    if (typeof error === 'string' && /^\d+$/.test(error.trim())) {
      return Number(error.trim());
    }
  }

  return null;
}

/**
 * Extract a QDN/Core numeric error code from a bridge rejection or from a
 * stringified node error body. This keeps the known 1401 semantic explicit
 * without scattering raw-number checks through stores.
 */
export function getQdnNodeErrorCode(error: unknown): number | null {
  const direct = numericErrorCode(error);
  if (direct !== null) {
    return direct;
  }

  if (!(error instanceof Error)) {
    return null;
  }

  const fromMessageText = /(?:^|\b)(?:QDN\s+)?error\s+(\d+)\b/i.exec(error.message);
  if (fromMessageText) {
    return Number(fromMessageText[1]);
  }

  const fromMessage = numericErrorCode(error.message);
  if (fromMessage !== null) {
    return fromMessage;
  }

  try {
    return numericErrorCode(JSON.parse(error.message) as unknown);
  } catch {
    return null;
  }
}

export function getQdnResourceReadErrorCode(error: unknown): QdnResourceReadErrorCode | null {
  if (error instanceof QdnResourceReadError) {
    return error.code;
  }

  if (
    isRecord(error) &&
    typeof error.code === 'string' &&
    (error.code === 'NOT_FOUND' ||
      error.code === 'BLOCKED' ||
      error.code === 'UNAVAILABLE' ||
      error.code === 'MALFORMED')
  ) {
    return error.code;
  }

  return null;
}

/**
 * Narrow confirmed-not-found classification. This intentionally excludes
 * `unavailable`, timeouts, and other transient read failures.
 */
export function isConfirmedQdnNotFoundError(error: unknown): boolean {
  const code = getQdnResourceReadErrorCode(error);
  if (code) {
    return code === 'NOT_FOUND';
  }

  if (getQdnNodeErrorCode(error) === QDN_FILE_NOT_FOUND_ERROR) {
    return CORE_ABSENCE_MESSAGE.test(errorText(error));
  }

  if (!(error instanceof Error)) {
    return false;
  }

  return (
    /\b(does not exist|not found|not published)\b/i.test(error.message) ||
    /\bcouldn't find put transaction\b/i.test(error.message) ||
    /\bno file exists\b/i.test(error.message)
  );
}

/** The node refuses to serve this publisher; neither absence nor a temporary failure. */
export function isBlockedQdnNameError(error: unknown): boolean {
  const code = getQdnResourceReadErrorCode(error);
  return code ? code === 'BLOCKED' : CORE_BLOCKED_MESSAGE.test(errorText(error));
}
