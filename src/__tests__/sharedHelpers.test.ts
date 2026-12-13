import { describe, expect, it, vi } from 'vitest';
import { utf8ToBase64 } from '../utils/base64';
import { dateTimeFormat } from '../utils/dateTimeFormat';
import { getZonedWallTime, isValidIanaTimeZone } from '../features/scheduling/services/timezone';
import { formatStationTimeInput } from '../utils/stationTime';

describe('utf8ToBase64', () => {
  it('encodes exactly like the form used in earlier publications', () => {
    for (const text of ['', 'plain', 'Õhtune raadio — 🎵', '{"title":"Žurnaal"}']) {
      expect(utf8ToBase64(text)).toBe(Buffer.from(text, 'utf8').toString('base64'));
    }
  });

  it('handles station documents of several megabytes', () => {
    const text = 'õ🎵x'.repeat(600_000);
    expect(utf8ToBase64(text) === Buffer.from(text, 'utf8').toString('base64')).toBe(true);
  });
});

describe('date formatters', () => {
  it('creates each format once and keeps timezones apart', () => {
    let created = 0;
    const Original = Intl.DateTimeFormat;
    class Counted extends Original {
      constructor(locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
        super(locale, options);
        created += 1;
      }
    }
    vi.stubGlobal('Intl', { ...Intl, DateTimeFormat: Counted });
    const at = Date.UTC(2026, 0, 1, 12);
    for (let index = 0; index < 50; index += 1) {
      expect(getZonedWallTime(at, 'Europe/Tallinn').hour).toBe(14);
      expect(getZonedWallTime(at, 'America/New_York').hour).toBe(7);
      expect(formatStationTimeInput(at, 'Europe/Tallinn')).toBe('14:00');
    }
    vi.unstubAllGlobals();
    expect(created).toBeGreaterThan(0);
    expect(created).toBeLessThanOrEqual(5);
    expect(dateTimeFormat('en-GB', { timeZone: 'UTC' })).toBe(
      dateTimeFormat('en-GB', { timeZone: 'UTC' }),
    );
  });

  it('still rejects an unknown timezone every time', () => {
    expect(isValidIanaTimeZone('Nowhere/City')).toBe(false);
    expect(isValidIanaTimeZone('Nowhere/City')).toBe(false);
  });
});
