/* ============================================================
 * NodeFM Station — Bulk Import Product Limits
 *
 * NodeFM product limits for a single staging batch. These are
 * independent of Qortium Core/Home resource limits.
 *
 * Binary MiB is used consistently:
 *   1 MiB = 1024 * 1024 bytes
 * ============================================================ */

import type { BulkImportRow } from './types';

export const BULK_IMPORT_MAX_TRACKS = 15;
export const MIB_BYTES = 1024 * 1024;
/** One audio file: up to 500 MiB, room for a long DJ set. */
export const BULK_IMPORT_MAX_FILE_BYTES = 500 * MIB_BYTES;
export const BULK_IMPORT_MAX_FILE_MIB = BULK_IMPORT_MAX_FILE_BYTES / MIB_BYTES;
/**
 * One batch, published in one Hub approval: up to 2 GiB. Hub receives the
 * files themselves, not a base64 copy.
 */
export const BULK_IMPORT_MAX_TOTAL_BYTES = 2048 * MIB_BYTES;

export type BulkImportLimits = {
  selectedCount: number;
  totalCount: number;
  selectedBytes: number;
  totalBytes: number;
  remainingCount: number;
  remainingBytes: number;
  exceedsTrackLimit: boolean;
  exceedsSizeLimit: boolean;
};

export function getSelectedBulkImportRows(rows: readonly BulkImportRow[]): BulkImportRow[] {
  return rows.filter((row) => row.selected);
}

export function getBulkImportLimits(rows: readonly BulkImportRow[]): BulkImportLimits {
  const selectedRows = getSelectedBulkImportRows(rows);
  const selectedCount = selectedRows.length;
  const selectedBytes = selectedRows.reduce(
    (sum, row) => sum + (row.localSource?.sizeBytes ?? 0),
    0,
  );
  const totalCount = rows.length;
  const totalBytes = rows.reduce((sum, row) => sum + (row.localSource?.sizeBytes ?? 0), 0);

  return {
    selectedCount,
    totalCount,
    selectedBytes,
    totalBytes,
    remainingCount: Math.max(BULK_IMPORT_MAX_TRACKS - selectedCount, 0),
    remainingBytes: Math.max(BULK_IMPORT_MAX_TOTAL_BYTES - selectedBytes, 0),
    exceedsTrackLimit: selectedCount > BULK_IMPORT_MAX_TRACKS,
    exceedsSizeLimit: selectedBytes > BULK_IMPORT_MAX_TOTAL_BYTES,
  };
}

/** The batch limit for messages: "2 GiB". */
export const BULK_IMPORT_MAX_TOTAL_LABEL = formatSize(BULK_IMPORT_MAX_TOTAL_BYTES);

/** MiB below 1 GiB, GiB from there: "165.7 MiB", "2 GiB", "1.3 GiB". */
export function formatSize(bytes: number): string {
  const gib = bytes / (1024 * MIB_BYTES);
  if (gib >= 1) return `${Number(gib.toFixed(1))} GiB`;
  return `${(bytes / MIB_BYTES).toFixed(1)} MiB`;
}

export function formatMib(bytes: number): string {
  return (bytes / MIB_BYTES).toFixed(1);
}
