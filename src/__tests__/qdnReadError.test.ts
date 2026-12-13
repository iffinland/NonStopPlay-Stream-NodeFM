/* ============================================================
 * NodeFM Station — QDN Read Error Classification (N-03)
 *
 * Core uses code 1401 / HTTP 404 for every failed read, so only the
 * message decides whether a resource is really absent.
 * ============================================================ */

import { describe, expect, it } from 'vitest';
import { isBlockedQdnNameError, isConfirmedQdnNotFoundError } from '../qortium/qdnReadError';

const BLOCKED = 'Unable to request missing data for file X because the name is blocked';

describe('QDN read error classification', () => {
  it.each([
    { error: 1401, message: "Couldn't find PUT transaction for name A" },
    new Error("QDN error 1401: Couldn't find PUT transaction for name A"),
    new Error('QDN error 1401: File not found'),
    new Error('QDN error 1401: no file exists'),
  ])('recognizes real absence: %s', (error) => {
    expect(isConfirmedQdnNotFoundError(error)).toBe(true);
  });

  it.each([
    { error: 1401, message: 'Data unavailable. Please try again later.' },
    new Error('QDN error 1401: Data unavailable. Please try again later.'),
    new Error('HTTP 404: {"error":1401,"message":"Data unavailable. Please try again later."}'),
    { error: 1401 },
    { error: 1401, message: BLOCKED },
    new Error(`QDN error 1401: ${BLOCKED}`),
  ])('does not call a temporary or blocked read absent: %s', (error) => {
    expect(isConfirmedQdnNotFoundError(error)).toBe(false);
  });

  it('recognizes a blocked publisher', () => {
    expect(isBlockedQdnNameError(new Error(`QDN error 1401: ${BLOCKED}`))).toBe(true);
    expect(isBlockedQdnNameError(new Error('QDN error 1401: Data unavailable.'))).toBe(false);
  });
});
