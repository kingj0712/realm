import { describe, expect, it } from 'vitest';
import { isDateOnly, isZeroDuration, parseHaDate } from './time';

describe('unit test time zone', () => {
  it('is pinned west of UTC, where a date-only string is the trap', () => {
    // vitest.global-setup.ts sets the zone. If this fails the pin is not
    // being applied, and the parseHaDate tests below can no longer catch the
    // bug they guard: in UTC the naive parse and the fixed one agree.
    expect(new Date(2026, 4, 16).getTimezoneOffset()).toBeGreaterThan(0);
    expect(new Date('2026-05-16').getDate()).toBe(15);
  });
});

describe('isDateOnly', () => {
  it('accepts a bare calendar date and nothing else', () => {
    expect(isDateOnly('2026-05-16')).toBe(true);
    expect(isDateOnly('2026-05-16T00:00:00')).toBe(false);
    expect(isDateOnly('2026-05-16T12:00:00+00:00')).toBe(false);
    expect(isDateOnly('May 16')).toBe(false);
    expect(isDateOnly('')).toBe(false);
  });
});

describe('parseHaDate', () => {
  it('keeps a date-only string on its own calendar day in local time', () => {
    // The old new Date('2026-05-16') was UTC midnight, so west of UTC the
    // local getters said May 15. Local parts must say the 16th everywhere.
    const d = parseHaDate('2026-05-16');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(4);
    expect(d.getDate()).toBe(16);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
  });

  it('names the right weekday for a date-only string', () => {
    // 2026-05-16 is a Saturday. The bug rendered it as Friday.
    expect(parseHaDate('2026-05-16').getDay()).toBe(6);
  });

  it('leaves strings that carry a time to the normal parser', () => {
    const local = parseHaDate('2026-05-14T15:00:00');
    expect(local.getTime()).toBe(new Date('2026-05-14T15:00:00').getTime());
    const zoned = parseHaDate('2026-05-14T15:00:00+00:00');
    expect(zoned.getTime()).toBe(Date.UTC(2026, 4, 14, 15, 0, 0));
  });

  it('returns an invalid date for text that is not a date', () => {
    expect(Number.isNaN(parseHaDate('not a date').getTime())).toBe(true);
  });
});

describe('isZeroDuration', () => {
  it('treats every zero padding as zero', () => {
    expect(isZeroDuration('0:00')).toBe(true);
    expect(isZeroDuration('00:00')).toBe(true);
    expect(isZeroDuration('0:00:00')).toBe(true);
    expect(isZeroDuration(' 00:00 ')).toBe(true);
    expect(isZeroDuration('0')).toBe(true);
  });

  it('does not hide a duration with time left', () => {
    expect(isZeroDuration('0:32')).toBe(false);
    expect(isZeroDuration('1:00')).toBe(false);
    expect(isZeroDuration('0:00:05')).toBe(false);
  });

  it('does not treat words or blanks as zero', () => {
    expect(isZeroDuration('')).toBe(false);
    expect(isZeroDuration('Done')).toBe(false);
    expect(isZeroDuration('-:--')).toBe(false);
  });
});
