import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  beginStartupRequest,
  configureStartupDiagnosticsForTest,
  getStartupDiagnosticsReport,
  recordStartupEvent,
  resetStartupDiagnosticsForTest,
} from './startupDiagnostics';

beforeEach(() => {
  resetStartupDiagnosticsForTest();
  configureStartupDiagnosticsForTest(true);
});
afterEach(() => configureStartupDiagnosticsForTest(false));

it('records nothing unless it was asked for', () => {
  configureStartupDiagnosticsForTest(false);
  recordStartupEvent('BRIDGE_READY');
  beginStartupRequest({ caller: 'test', action: 'GET_NAME_DATA', retry: 1 })('success');
  expect(getStartupDiagnosticsReport().events).toEqual([]);
});

it('pairs requests with their result and counts repeated ones', () => {
  for (let index = 0; index < 2; index += 1) {
    beginStartupRequest({ caller: 'test', action: 'GET_NAME_DATA', retry: 1 })('success');
  }
  beginStartupRequest({ caller: 'test', action: 'GET_BALANCE', retry: 1 })('error');
  const report = getStartupDiagnosticsReport();
  expect(report.events).toHaveLength(6);
  expect(report.events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(report.duplicateRequests).toHaveLength(1);
  expect(report.duplicateRequests[0].count).toBe(2);
});

it('never stores secrets from an error text', () => {
  recordStartupEvent('STARTUP_STATE', {
    detail: 'failed: password=hunter2, seed: abcdef privateKey=xyz',
  });
  const detail = getStartupDiagnosticsReport().events[0].detail ?? '';
  expect(detail).not.toMatch(/hunter2|abcdef|xyz/);
  expect(detail).toContain('password=[redacted]');
});

it('keeps the report small', () => {
  for (let index = 0; index < 500; index += 1) recordStartupEvent('SCHEDULE_USABLE');
  expect(getStartupDiagnosticsReport().events).toHaveLength(400);
});
