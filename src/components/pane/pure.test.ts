import { describe, expect, it } from 'vitest';
import { dialGeometry, dialPoint, dialSizeFor, footFits, fractionOf } from './dialGeometry';
import { pickRows, pickWithHeadings, roomAcross, roomDown, rowsThatFit } from './rows';
import { splitDays } from './stateDays';
import { bandOf, evaluateThresholds, limitsOf } from './thresholds';
import { parseCapacity, percentFactor } from '../tiles/capacity';

describe('the rows of a list', () => {
  it('are all of them when they fit', () => {
    expect(rowsThatFit(7, roomDown(7 * 24, 24))).toBe(7);
    expect(rowsThatFit(7, null)).toBe(7);
  });

  it('give 20px to the line that counts the others, and not a row of their own', () => {
    expect(roomDown(4 * 24, 24)).toEqual({ all: 4, some: 3, counted: true });
    // 188px of events 40 high: four and the line, where it was three over a hole.
    expect(roomDown(188, 40)).toEqual({ all: 4, some: 4, counted: true });
    expect(rowsThatFit(9, roomDown(188, 40))).toBe(4);
  });

  it('have a second row before they have that line, and the header counts', () => {
    expect(roomDown(88, 40)).toEqual({ all: 2, some: 2, counted: false });
    expect(roomDown(64, 32)).toEqual({ all: 2, some: 2, counted: false });
    // One row and the line where there is no second one, and one row alone.
    expect(roomDown(64, 40)).toEqual({ all: 1, some: 1, counted: true });
    expect(roomDown(44, 40)).toEqual({ all: 1, some: 1, counted: false });
    expect(roomDown(10, 40)).toEqual({ all: 0, some: 0, counted: false });
    expect(roomDown(-6, 40)).toEqual({ all: 0, some: 0, counted: false });
  });

  it('count in the place of the last row where they stand in columns', () => {
    expect(roomAcross(3, 3)).toEqual({ all: 9, some: 8, counted: true });
    expect(roomAcross(1, 1)).toEqual({ all: 1, some: 1, counted: false });
  });

  it('do not end on a heading, or count one as left out', () => {
    const rows = ['a', '-', 'b', '-', 'c', 'd'];
    const heading = (r: string) => r === '-';
    const pick = (room: number, first?: (r: string) => boolean) => {
      const { shown, more } = pickWithHeadings(rows, roomDown(room * 20, 20), heading, first);
      return `${shown.join('')} +${more}`;
    };
    expect([6, 5, 4, 3].map((room) => pick(room))).toEqual(['a-b-cd +0', 'a-b +2', 'a-b +2', 'a +3']);
    // In a slot of one the row, and not the line that counts.
    expect(pick(1)).toBe('a +3');
    // The one that matters stays, with the heading it stands under.
    expect(pick(3, (r) => r === 'd')).toBe('-d +3');
  });

  it('are the ones that matter most, in the order they came in', () => {
    expect(pickRows([1, 5, 2, 9, 3], 2, (n) => n)).toEqual([5, 9]);
    expect(pickRows([1, 5, 2, 9, 3], 3, (n) => n > 4)).toEqual([1, 5, 9]);
  });
});

describe('thresholds', () => {
  it('calls a reading nobody checked idle, not ok', () => {
    expect(evaluateThresholds(5, undefined)).toBe('idle');
    expect(evaluateThresholds(5, { warn: {} })).toBe('idle');
    expect(evaluateThresholds(5, { warn: { gt: 10 } })).toBe('ok');
    // From the days when they were typed as JSON.
    const typed = { warn: { lt: '6' }, alarm: { lt: ' 4 ' } } as never;
    expect(evaluateThresholds(3, typed)).toBe('alarm');
    expect(evaluateThresholds(5, typed)).toBe('warn');
    expect(evaluateThresholds(5, { alarm: { lt: '' }, warn: { gt: 'high' } } as never)).toBe('idle');
  });

  it('puts alarm before warn', () => {
    const t = { warn: { gt: 70 }, alarm: { gt: 85 } };
    expect(evaluateThresholds(70, t)).toBe('ok');
    expect(evaluateThresholds(71, t)).toBe('warn');
    expect(evaluateThresholds(90, t)).toBe('alarm');
  });

  it('takes the inner limit on each side as the band', () => {
    expect(bandOf({ warn: { lt: 12, gt: 18 }, alarm: { lt: 8, gt: 25 } })).toEqual({ lo: 12, hi: 18 });
    expect(bandOf({ alarm: { gt: 25 } })).toEqual({ lo: null, hi: 25 });
    expect(bandOf({})).toBeNull();
  });

  it('counts a reading exactly at the limit only when the limits are inclusive', () => {
    const tank = { warn: { lt: 25 }, alarm: { lt: 10 } };
    expect(evaluateThresholds(25, tank)).toBe('ok');
    expect(evaluateThresholds(25, { ...tank, inclusive: true })).toBe('warn');
    expect(evaluateThresholds(10, { ...tank, inclusive: true })).toBe('alarm');
    expect(evaluateThresholds(25.1, { ...tank, inclusive: true })).toBe('ok');
  });

  it('survives whatever was typed into the JSON field', () => {
    expect(limitsOf({ warn: { gt: 'hot', lt: NaN } } as never)).toEqual([]);
    expect(limitsOf('nonsense' as never)).toEqual([]);
  });
});

describe('dial', () => {
  it('starts at bottom left, ends at bottom right and passes the top', () => {
    const g = dialGeometry(180);
    const [a, top, b] = [0, 0.5, 1].map((f) => dialPoint(g, f, g.radius));
    expect(a.x).toBeLessThan(g.center);
    expect(b.x).toBeGreaterThan(g.center);
    expect(a.y).toBeCloseTo(b.y);
    expect(top.x).toBeCloseTo(g.center);
    expect(top.y).toBeLessThan(g.center);
  });

  it('is never bigger than 180, nor than its box', () => {
    expect(dialSizeFor(600, 600)).toBe(180);
    for (const [w, h] of [
      [312, 168],
      [151, 168],
      [218, 120],
    ]) {
      const size = dialSizeFor(w, h);
      expect(size).toBeLessThanOrEqual(w);
      expect(dialGeometry(size).arcHeight + 18).toBeLessThanOrEqual(h);
      expect(size % 2).toBe(0);
    }
  });

  it('has room for the high and low between its ends, unless they are long', () => {
    expect(footFits(dialGeometry(172), 'H 16.2 L 12.7', '0', '30')).toBe(true);
    expect(footFits(dialGeometry(150), 'H 16.2 L 12.7', '0', '30')).toBe(true);
    expect(footFits(dialGeometry(112), 'H 16.2 L 12.7', '0', '30')).toBe(false);
    expect(footFits(dialGeometry(172), 'H 1,234,567.9 L 1,230,000.0', '0', '100')).toBe(false);
  });

  it('clamps a reading off the scale and survives a scale of nothing', () => {
    expect(fractionOf(40, 0, 30)).toBe(1);
    expect(fractionOf(-4, 0, 30)).toBe(0);
    expect(fractionOf(5, 10, 10)).toBe(0);
  });
});

describe('splitDays', () => {
  it('cuts a segment at local midnight, today last', () => {
    // The test zone is America/Detroit (vitest.global-setup.ts).
    const now = new Date(2026, 11, 24, 15, 0).getTime();
    const segments = [
      {
        state: 'on',
        start: new Date(2026, 11, 23, 22, 0).getTime(),
        end: new Date(2026, 11, 24, 2, 0).getTime(),
      },
    ];
    const days = splitDays(segments, now, 3);
    expect(days.map((d) => new Date(d.from).getDate())).toEqual([22, 23, 24]);
    expect(days[0].segments).toEqual([]);
    expect(days[1].segments[0].end).toBe(days[1].to);
    expect(days[2].segments[0].start).toBe(days[2].from);
  });

  it('gives the day the clocks change its real length', () => {
    const [day] = splitDays([], new Date(2026, 10, 1, 12, 0).getTime(), 1);
    expect(day.to - day.from).toBe(25 * 3_600_000);
  });
});

describe('parseCapacity', () => {
  it('reads what people type', () => {
    expect(parseCapacity('275 GAL')).toEqual({ amount: 275, unit: 'gal' });
    expect(parseCapacity('1,000 L')).toEqual({ amount: 1000, unit: 'L' });
    expect(parseCapacity('40lb')).toEqual({ amount: 40, unit: 'lb' });
  });

  it('gives up on text with no number in front', () => {
    expect(parseCapacity('big one')).toBeNull();
    expect(parseCapacity(undefined)).toBeNull();
    expect(parseCapacity('0 gal')).toBeNull();
  });

  it('uses the attribute of the sensor when the pane says nothing', () => {
    expect(parseCapacity(undefined, 500)).toEqual({ amount: 500, unit: 'gal' });
    expect(parseCapacity('275 gal', 500)?.amount).toBe(275);
  });
});

describe('percentFactor', () => {
  const tank = { amount: 275, unit: 'gal' };

  it('leaves percent alone and works out a volume from the size of the tank', () => {
    expect(percentFactor('%', tank)).toBe(1);
    expect(percentFactor('', null)).toBe(1);
    expect(129 * percentFactor('gal', tank)!).toBeCloseTo(46.9, 1);
    expect(percentFactor('gallons', tank)).toBe(percentFactor('gal', tank));
    expect(percentFactor('L', { amount: 1000, unit: 'l' })).toBe(0.1);
  });

  it('makes no level out of a volume it cannot place', () => {
    expect(percentFactor('gal', null)).toBeNull();
    expect(percentFactor('L', tank)).toBeNull();
  });
});
