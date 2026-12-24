import { describe, expect, it, vi, afterEach } from 'vitest';
import { formatWib, isCalendarDate, todayInJakarta } from '@/lib/dates';

describe('Dates in Asia/Jakarta', () => {
  afterEach(() => vi.useRealTimers());

  it('moves to the next day at midnight WIB, not UTC', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T16:59:00Z'));
    expect(todayInJakarta()).toBe('2026-12-24');
    vi.setSystemTime(new Date('2026-12-24T17:00:00Z'));
    expect(todayInJakarta()).toBe('2026-12-25');
  });

  it('accepts only real calendar dates', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false);
    expect(isCalendarDate('24-12-2026')).toBe(false);
  });

  it('formats timestamps and falls back for missing ones', () => {
    expect(formatWib('2026-10-13T23:15:00.000Z', '-')).toBe('2026-10-14 06:15 WIB');
    expect(formatWib(null, 'Menunggu')).toBe('Menunggu');
    expect(formatWib('bukan tanggal', '-')).toBe('bukan tanggal');
  });
});
