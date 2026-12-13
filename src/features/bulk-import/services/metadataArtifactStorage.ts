/* ============================================================
 * NodeFM Station — Bulk Import Metadata Artifacts
 *
 * The exact metadata document of a started publication, kept for the browser
 * tab so a reload can still verify or repeat it. Storage can be full or
 * blocked; the copy in memory then serves the open page.
 * ============================================================ */

import type { BulkImportMetadataArtifact } from '../metadataExport';

const storageKey = (batchId: string, rowId: string) => `nodefm.bulk.metadata:${batchId}:${rowId}`;

export function storeMetadataArtifact(
  batchId: string,
  rowId: string,
  artifact: BulkImportMetadataArtifact,
): void {
  try {
    window.sessionStorage.setItem(storageKey(batchId, rowId), JSON.stringify(artifact));
  } catch {
    // An older copy must not survive: it describes another revision.
    removeMetadataArtifacts(batchId, [rowId]);
  }
}

/** Not validated here; the caller compares its fingerprint and revision. */
export function readMetadataArtifact(
  batchId: string,
  rowId: string,
): BulkImportMetadataArtifact | null {
  try {
    return JSON.parse(window.sessionStorage.getItem(storageKey(batchId, rowId)) || 'null');
  } catch {
    return null;
  }
}

export function removeMetadataArtifacts(batchId: string, rowIds: Iterable<string>): void {
  try {
    for (const rowId of rowIds) window.sessionStorage.removeItem(storageKey(batchId, rowId));
  } catch {
    // Storage is blocked, so there is nothing to remove.
  }
}
