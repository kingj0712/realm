import { describe, expect, it } from 'vitest';
import { marksOf, normalBand, oddity, placeOn, rulerFor, verdict, withMark } from './limits';

describe('one prop for all of them', () => {
  it('reads them and writes them back', () => {
    const props = { entityId: 'x', thresholds: { warn: { gt: 70 }, alarm: { gt: 85, lt: 5 } } };
    expect(marksOf(props, 'both')).toEqual({ warnAbove: 70, alarmAbove: 85, alarmBelow: 5 });
    expect(withMark(props, 'both', 'warnBelow', 10)).toEqual({
      entityId: 'x',
      thresholds: { warn: { lt: 10, gt: 70 }, alarm: { gt: 85, lt: 5 } },
    });
  });

  it('leaves nothing behind when the last one goes', () => {
    const props = { entityId: 'x', thresholds: { warn: { gt: 70 } } };
    expect(withMark(props, 'both', 'warnAbove', undefined)).toEqual({ entityId: 'x' });
  });

  it('keeps that a mark counts as past it, as after a ring', () => {
    const props = { thresholds: { warn: { lt: 25 }, inclusive: true } };
    expect(withMark(props, 'both', 'alarmBelow', 10).thresholds).toEqual({
      warn: { lt: 25 },
      alarm: { lt: 10 },
      inclusive: true,
    });
  });

  it('does not stumble over what somebody once wrote by hand', () => {
    expect(marksOf({ thresholds: { warn: { gt: '70' } } }, 'both')).toEqual({});
    expect(marksOf({ thresholds: null }, 'both')).toEqual({});
  });
});

describe('two props for a tank', () => {
  it('shows the marks the pane draws by itself', () => {
    expect(marksOf({}, 'low')).toEqual({ warnBelow: 25, alarmBelow: 10 });
    expect(marksOf({ warnBelow: null }, 'low')).toEqual({ alarmBelow: 10 });
  });
  it('says none where there is to be none', () => {
    expect(withMark({ warnBelow: 25 }, 'low', 'warnBelow', undefined)).toEqual({ warnBelow: null });
  });
});

it('says what is odd about them', () => {
  expect(oddity({ warnBelow: 20, alarmBelow: 10 })).toBeNull();
  expect(oddity({ warnBelow: 10, alarmBelow: 20 })).toMatch(/before the warning/);
  expect(oddity({ warnAbove: 80, alarmAbove: 70 })).toMatch(/before the warning/);
  expect(oddity({ warnBelow: 60, warnAbove: 40 })).toMatch(/nothing is normal/);
});

it('says what they mean for the number of now', () => {
  expect(verdict(5, { alarmBelow: 10 }, false)).toBe('an alarm now');
  expect(verdict(15, { warnBelow: 20, alarmBelow: 10 }, false)).toBe('a warning now');
  expect(verdict(50, { warnBelow: 20 }, false)).toBe('normal now');
  expect(verdict(50, {}, false)).toBe('no limits');
  expect(verdict(25, { warnBelow: 25 }, true)).toBe('a warning now');
});

describe('the ruler', () => {
  const usual = { min: 0, max: 20 };
  it('has the number of now and every mark on it', () => {
    expect(rulerFor(usual, {}, 8, false)).toEqual(usual);
    const wide = rulerFor(usual, { alarmAbove: 40 }, -5, false);
    expect(wide.min).toBeLessThan(-5);
    expect(wide.max).toBeGreaterThan(40);
    // One with ends of its own keeps them.
    expect(rulerFor(usual, { alarmAbove: 40 }, 8, true)).toEqual(usual);
  });
  it('places things in percent and never beside it', () => {
    expect(placeOn(usual, 5)).toBe(25);
    expect(placeOn(usual, 50)).toBe(100);
    expect(placeOn({ min: 3, max: 3 }, 3)).toBe(0);
  });
  it('has a band where nothing is wrong', () => {
    expect(normalBand(usual, {})).toBeNull();
    expect(normalBand(usual, { warnBelow: 5, alarmBelow: 2 })).toEqual({ from: 25, to: 100 });
    expect(normalBand(usual, { warnBelow: 15, warnAbove: 10 })).toBeNull();
  });
});
