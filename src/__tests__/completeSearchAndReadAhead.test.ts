import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../qortium/bridge', () => ({ sendBridgeRequest: vi.fn() }));

import { sendBridgeRequest } from '../qortium/bridge';
import { searchAllQdnResources } from '../qortium/searchAll';
import { readAhead } from '../utils/mapConcurrent';
import {
  clearCoverUrlCache,
  resolveQdnCoverUrl,
} from '../features/radio/player/resolveTrackPlayback';

const mockedSend = vi.mocked(sendBridgeRequest);
const row = (index: number) => ({ service: 'JSON', name: 'A', identifier: `like-${index}` });
const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => row(from + index));

beforeEach(() => {
  mockedSend.mockReset();
  clearCoverUrlCache();
});

describe('searches across all publishers', () => {
  it('reads every page until a short one', async () => {
    mockedSend.mockImplementation(async ({ offset = 0 }: Record<string, unknown>) =>
      offset === 0 ? rows(0, 500) : rows(500, 120),
    );
    const result = await searchAllQdnResources({ service: 'JSON', query: 'like-', prefix: true });
    expect(result.complete).toBe(true);
    expect(result.results).toHaveLength(620);
    expect(mockedSend.mock.calls.map(([request]) => request.offset)).toEqual([undefined, 500]);
  });

  it('says so when a node ignores paging', async () => {
    mockedSend.mockResolvedValue(rows(0, 500));
    const result = await searchAllQdnResources({ service: 'JSON', query: 'like-' });
    expect(result).toMatchObject({ complete: false });
    expect(result.results).toHaveLength(500);
    expect(mockedSend).toHaveBeenCalledTimes(2);
  });

  it('keeps the first pages when a later one fails, but not a failed search', async () => {
    mockedSend.mockResolvedValueOnce(rows(0, 500)).mockRejectedValueOnce(new Error('timeout'));
    await expect(searchAllQdnResources({ service: 'JSON' })).resolves.toMatchObject({
      complete: false,
    });
    mockedSend.mockRejectedValueOnce(new Error('timeout'));
    await expect(searchAllQdnResources({ service: 'JSON' })).rejects.toThrow('timeout');
  });
});

describe('reading records ahead', () => {
  it('reads each key once, in parallel up to the limit, and keeps errors per key', async () => {
    let active = 0;
    let most = 0;
    const read = vi.fn(async (key: string) => {
      most = Math.max(most, ++active);
      await Promise.resolve();
      active -= 1;
      if (key === 'b') throw new Error('b failed');
      return key.toUpperCase();
    });
    const get = await readAhead(['a', 'b', 'a', 'c', 'd'], read, 3);
    expect(read).toHaveBeenCalledTimes(4);
    expect(most).toBe(3);
    expect(get('a')).toBe('A');
    expect(() => get('b')).toThrow('b failed');
    expect(() => get('x')).toThrow('not requested');
  });
});

describe('covers in lists', () => {
  const cover = (identifier: string) => ({ service: 'IMAGE', name: 'A', identifier });

  it('asks once for a cover shown in several rows', async () => {
    mockedSend.mockImplementation(async ({ action }) =>
      action === 'GET_QDN_RESOURCE_URL' ? '/cover' : { status: 'READY' },
    );
    await Promise.all([cover('x'), cover('x'), cover('x')].map(resolveQdnCoverUrl));
    expect(mockedSend).toHaveBeenCalledTimes(2);
  });

  it('never resolves more than eight covers at once and still finishes all', async () => {
    let active = 0;
    let most = 0;
    mockedSend.mockImplementation(async ({ action }) => {
      if (action === 'GET_QDN_RESOURCE_URL') {
        active -= 1;
        return '/cover';
      }
      most = Math.max(most, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      return { status: 'READY' };
    });
    const urls = await Promise.all(
      Array.from({ length: 30 }, (_, index) => resolveQdnCoverUrl(cover(`c${index}`))),
    );
    expect(urls.every((url) => url === '/cover')).toBe(true);
    expect(most).toBe(8);
  });
});
