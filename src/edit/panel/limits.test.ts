import { describe, expect, it } from 'vitest';
import type { Props } from '../looks';
import {
  marksOf,
  normalBand,
  oddity,
  placeOn,
  rulerFor,
  verdict,
  withMark,
  withRoom,
  type Moved,
} from './limits';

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
    // The pane compares it as the number it is, so the field shows it.
    expect(marksOf({ thresholds: { warn: { gt: '70' }, alarm: { gt: 'high' } } }, 'both')).toEqual({
      warnAbove: 70,
    });
    expect(marksOf({ thresholds: null }, 'both')).toEqual({});
  });
});

describe('two props for a tank', () => {
  it('shows the marks the pane draws by itself', () => {
    expect(marksOf({}, 'low')).toEqual({ warnBelow: 25, alarmBelow: 10 });
    expect(marksOf({ warnBelow: null }, 'low')).toEqual({ alarmBelow: 10 });
  });
  it('has none of them where the number is no percent', () => {
    expect(marksOf({ alarmBelow: 30 }, 'low', false)).toEqual({ alarmBelow: 30 });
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

describe('a dial with a limit past its end', () => {
  const usual = { min: 0, max: 10 };
  // What the field does: every number typed after the other, and what it has moved.
  const typed = (props: Props, ...numbers: Array<number | undefined>): Props => {
    let moved: Moved | null = null;
    return numbers.reduce<Props>((before, warnAbove) => {
      const after = withMark(before, 'both', 'warnAbove', warnAbove);
      const room = withRoom(before, after, usual, { unit: 'in', moved });
      moved = room.moved;
      return room.props;
    }, props);
  };
  const dial = { min: 0, max: 10 };

  it('makes room for it', () => {
    expect(typed(dial, 14)).toMatchObject({ min: 0, max: 20, thresholds: { warn: { gt: 14 } } });
    expect(typed({}, 14)).toMatchObject({ max: 20 });
    // The second one, further out, and the dial is not half empty for it.
    const first = typed(dial, 14);
    expect(withRoom(first, withMark(first, 'both', 'alarmAbove', 17), usual).props.max).toBe(20);
    expect(typed(dial, 0.4)).toMatchObject({ max: 10 });
    // At the very end it could not be seen, and the dial would be full.
    expect(typed(dial, 10).max).toBeGreaterThan(10);
    const cold = withRoom(dial, withMark(dial, 'both', 'warnBelow', -4), usual).props;
    expect(cold.min).toBeLessThan(-4);
    expect(cold.max).toBe(10);
  });
  it('and below its start, not all the way to 0', () => {
    const mains = { min: 200, max: 260 };
    const low = withRoom(mains, withMark(mains, 'both', 'alarmBelow', 195), usual).props;
    expect(low).toMatchObject({ min: 150, max: 260 });
  });
  it('leaves it alone while they fit, and percent at 100', () => {
    expect(typed(dial, 8)).toMatchObject({ min: 0, max: 10 });
    expect(typed({}, 8)).not.toHaveProperty('max');
    const full = { min: 0, max: 100 };
    expect(withRoom(full, withMark(full, 'both', 'warnAbove', 100), full, { unit: '%' }).props.max).toBe(100);
  });
  it('takes it back after a slip, and else never draws another dial', () => {
    expect(typed(dial, 1400).max).toBeGreaterThan(1400);
    expect(typed(dial, 1400, 14).max).toBe(20);
    expect(typed(dial, 1400, undefined).max).toBe(10);
    expect(typed(dial, 14, 11).max).toBe(20);
    expect(typed(dial, 14, undefined)).toEqual({ min: 0, max: 20 });
    expect(typed({ min: 0, max: 48 }, 14, undefined).max).toBe(48);
  });
  it('never takes back an end that somebody has typed', () => {
    // A machine that is off, so that the usual end of its dial is far below.
    const machine = { min: 0, max: 1000 };
    expect(typed(machine, 850, undefined)).toEqual(machine);
    expect(typed(machine, 850, 200).max).toBe(1000);
    // Nor one that was typed after a slip.
    const slip = withMark(dial, 'both', 'warnAbove', 1400);
    const { moved } = withRoom(dial, slip, usual);
    const own = { ...slip, max: 1500 };
    expect(withRoom(own, withMark(own, 'both', 'warnAbove', 14), usual, { moved }).props.max).toBe(1500);
  });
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
