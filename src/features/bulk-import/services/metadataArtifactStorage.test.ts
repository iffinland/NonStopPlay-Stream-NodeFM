// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { BulkImportMetadataArtifact } from '../metadataExport';
import {
  readMetadataArtifact,
  removeMetadataArtifacts,
  storeMetadataArtifact,
} from './metadataArtifactStorage';

const artifact = { json: '{"title":"Song"}', fileName: 'a.json' } as BulkImportMetadataArtifact;

// The prototype of the page's own storage; Node has another `Storage`.
const storage = Object.getPrototypeOf(window.sessionStorage) as Storage;

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

it('keeps artifacts per batch and row until they are removed', () => {
  storeMetadataArtifact('b', '1', artifact);
  storeMetadataArtifact('b', '2', artifact);
  expect(readMetadataArtifact('b', '1')).toEqual(artifact);
  expect(readMetadataArtifact('other', '1')).toBeNull();
  removeMetadataArtifacts('b', ['1']);
  expect(readMetadataArtifact('b', '1')).toBeNull();
  expect(readMetadataArtifact('b', '2')).toEqual(artifact);
});

it('does not stop a publication when storage is full, and drops the older copy', () => {
  storeMetadataArtifact('b', '1', artifact);
  vi.spyOn(storage, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  expect(() => storeMetadataArtifact('b', '1', { ...artifact, json: '{}' })).not.toThrow();
  expect(readMetadataArtifact('b', '1')).toBeNull();
});

it('survives blocked or damaged storage', () => {
  window.sessionStorage.setItem('nodefm.bulk.metadata:b:1', '{broken');
  expect(readMetadataArtifact('b', '1')).toBeNull();
  vi.spyOn(storage, 'removeItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  expect(() => removeMetadataArtifacts('b', ['1'])).not.toThrow();
});
