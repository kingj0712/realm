import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS } from '../../hass/historySeries';
import { figuresAs, figuresIn } from './dayFigures';
import { daysFromList, summarizeDays, usualByNow, type DayValue } from './dailyValues';
import { flowFits, flowGeometry, flowSeconds, pipeWidth } from './flowGeometry';
import { plotLine, plotSpread, timeTicks, valueTicks } from './plotAxis';
import { mixOf, mixText, roleOf } from './powerRoles';
import type { SankeyReading } from './sankeyInput';
import { foldSmall, spreadLabels } from './sankeyLabels';
import { blockAt, changesAfter, scheduleBlocks } from './schedule';

// The arithmetic under the chart panes. What the panes then say is in
// chartTiles.test.tsx, and what they look like in tests/panes/charts.ts.

const LOCALE_24 = { language: 'en', time_format: '24' as const };
const NOW = new Date(2026, 11, 24, 20, 47).getTime();
const midnight = (daysAgo: number) => new Date(2026, 11, 24 - daysAgo).getTime();

describe('plotLine', () => {
  const points = (...hoursAgo: number[]) => hoursAgo.map((h) => ({ t: NOW - h * HOUR_MS, v: h }));

  it('stands every average at the end of its stretch, and none after now', () => {
    expect(plotLine(points(3, 2, 0.5), HOUR_MS, NOW)).toEqual([
      [NOW - 2 * HOUR_MS, 3],
      [NOW - HOUR_MS, 2],
      [NOW, 0.5],
    ]);
  });

  it('lifts the pen over a hole in the data', () => {
    const line = plotLine(points(9, 8, 3, 2), HOUR_MS, NOW);
    expect(line.map(([, v]) => v)).toEqual([9, 8, null, 3, 2]);
    // Right after the last average before it, so nothing is drawn into the hole.
    expect(line[2][0]).toBe(NOW - 7 * HOUR_MS + 1);
  });
});

describe('plotSpread', () => {
  const HOUR = 3_600_000;
  it('is as high as the readings moved, and nothing where there was one', () => {
    const { floor, height } = plotSpread(
      [
        { t: 0, v: 2, lo: 1, hi: 5 },
        { t: HOUR, v: 3 },
      ],
      HOUR,
      2 * HOUR,
    );
    expect(floor.map(([, v]) => v).slice(0, 2)).toEqual([1, 3]);
    expect(height.map(([, v]) => v).slice(0, 2)).toEqual([4, 0]);
    expect(floor.map(([t]) => t)).toEqual(height.map(([t]) => t));
  });
});

describe('valueTicks', () => {
  it('counts in ones, twos and fives, inside the scale', () => {
    expect(valueTicks(47.6, 62.4, 3)).toEqual({ values: [50, 55, 60], decimals: 0 });
    expect(valueTicks(1.2, 3.9, 5)).toEqual({ values: [1.5, 2, 2.5, 3, 3.5], decimals: 1 });
    expect(valueTicks(12.05, 12.55, 3)).toEqual({ values: [12.2, 12.4], decimals: 1 });
    // One round number in it is no scale: two of the finer steps then.
    expect(valueTicks(1.6, 2.9, 2).values).toHaveLength(2);
    expect(valueTicks(1.6, 2.9, 1).values).toHaveLength(1);
  });

  it('never gives more than there is room for, whatever the numbers', () => {
    for (const [min, max] of [
      [0, 1],
      [-40, 110],
      [0.0012, 0.0019],
      [99_000, 1_250_000],
    ]) {
      for (const most of [1, 2, 3, 5]) {
        const { values } = valueTicks(min, max, most);
        expect(values.length).toBeLessThanOrEqual(most);
        for (const v of values) expect(v >= min && v <= max).toBe(true);
      }
    }
  });

  it('has nothing to say about a scale without a height', () => {
    expect(valueTicks(5, 5, 3).values).toEqual([]);
    expect(valueTicks(NaN, 5, 3).values).toEqual([]);
  });
});

describe('timeTicks', () => {
  const texts = (hours: number, most: number) =>
    timeTicks(NOW - hours * HOUR_MS, NOW, most, LOCALE_24).map((t) => t.text);

  it('puts the marks on whole hours of the local clock', () => {
    expect(texts(24, 4)).toEqual(['00', '06', '12', '18']);
    expect(texts(24, 9)).toEqual(['21', '00', '03', '06', '09', '12', '15', '18']);
    expect(texts(1, 4)).toEqual(['20:00', '20:15', '20:30', '20:45']);
  });

  it('counts in days once hours would say nothing', () => {
    expect(texts(7 * 24, 4)).toEqual(['Dec 19', 'Dec 21', 'Dec 23']);
  });

  it('stays on the hour across a daylight saving change', () => {
    // In a zone that has one. Elsewhere this is an ordinary day.
    const start = new Date(2026, 2, 7, 13).getTime();
    for (const { t } of timeTicks(start, start + DAY_MS, 4, LOCALE_24)) {
      expect(new Date(t).getMinutes()).toBe(0);
      expect(new Date(t).getHours() % 6).toBe(0);
    }
  });
});

describe('days from a list', () => {
  it('ends today and leaves the holes in', () => {
    const days = daysFromList([22, null, 45, 'x', 30], NOW, 14);
    expect(days.map((d) => d.value)).toEqual([22, null, 45, null, 30]);
    expect(days[4]).toMatchObject({ today: true, from: midnight(0) });
    expect(days[0].from).toBe(midnight(4));
  });

  it('takes the newest ones, and nothing from something that is no list', () => {
    expect(daysFromList([1, 2, 3, 4], NOW, 2).map((d) => d.value)).toEqual([3, 4]);
    for (const raw of [5, 'abc', { 0: 22, length: 1 }, null, undefined, true])
      expect(daysFromList(raw, NOW, 7)).toEqual([]);
  });
});

describe('summarizeDays', () => {
  const days = daysFromList([20, 40, 30, 2], NOW, 14);

  it('keeps a day that is still going out of the average', () => {
    const sum = summarizeDays(days)!;
    expect(sum.average).toBe(30);
    expect(sum.averaged).toBe(3);
    expect(sum.total).toBe(92);
    expect(sum.count).toBe(4);
  });

  it('has nothing to say about nothing', () => {
    expect(summarizeDays([])).toBeNull();
  });
});

describe('what is usual by now', () => {
  const by = (...hours: (number | null)[]): DayValue[] =>
    hours.map((byNow, i) => ({
      ...{ from: i, value: byNow == null ? null : byNow * 2, byNow, lo: null, hi: null },
      today: i === hours.length - 1,
    }));

  it('is the average of the finished days, from five of them on', () => {
    expect(usualByNow(by(8, 10, 9, 11, 12, 99))).toBe(10);
    expect(usualByNow(by(8, 10, null, 9, 11, 12, 99))).toBe(10);
    expect(usualByNow(by(8, 10, 9, 11, 99))).toBeNull();
    // A list has no hours.
    expect(usualByNow(daysFromList([1, 2, 3, 4, 5, 6, 7], NOW, 7))).toBeNull();
  });

  it('is nothing for what does not happen on most days', () => {
    expect(usualByNow(by(0, 0, 40, 0, 0, 40, 0, 0))).toBeNull();
    expect(usualByNow(by(0, 3, 4, 0, 2, 6, 0))).toBe(2.5);
  });
});

describe('figuresAs', () => {
  const hero = { text: '3,281.88', unit: 'L' };
  const month = [
    { label: 'High', value: '399.93', unit: 'Dec 14' },
    { label: 'Low', value: '160.05', unit: 'Dec 16' },
    { label: 'Total, 28 d', value: '7,589.33', unit: 'L' },
  ];
  const small = [
    { label: 'High', value: '20', unit: 'Dec 14' },
    { label: 'Low', value: '8', unit: 'Dec 16' },
  ];

  it('stands them in rows where a number and its date are wider than a cell', () => {
    // Home Assistant's sidebar leaves 282px for three columns of a 1440 screen.
    expect(figuresAs({ w: 282, h: 328 }, hero, month)).toBe('rows');
    expect(figuresAs({ w: 572, h: 328 }, hero, month)).toBe('rows');
    expect(figuresAs({ w: 736, h: 328 }, hero, month)).toBeUndefined();
    expect(figuresAs({ w: 282, h: 328 }, hero, small)).toBeUndefined();
  });

  it('has as many as stand in one row, and three at least', () => {
    const today = { text: '11.3', unit: 'kWh' };
    expect(figuresIn({ w: 282, h: 328 }, today)).toBe(3);
    // XL beside the sidebar of Home Assistant, and without it.
    expect(figuresIn({ w: 572, h: 328 }, today)).toBe(3);
    expect(figuresIn({ w: 736, h: 328 }, today)).toBeGreaterThanOrEqual(4);
    // Rows under each other, and the strip.
    expect(figuresIn({ w: 572, h: 216 }, today)).toBe(Infinity);
    expect(figuresIn({ w: 1152, h: 104 }, today)).toBe(Infinity);
  });

  it('counts the last one of a row to the edge of the pane', () => {
    // A meter in Wh: the third number stood 3px over it.
    const big = ['18,894', '105,394', '431,389'].map((value) => ({ label: 'x', value }));
    expect(figuresAs({ w: 282, h: 328 }, hero, big)).toBe('rows');
    expect(figuresAs({ w: 336, h: 328 }, hero, big)).toBeUndefined();
  });

  it('leaves the other sizes to the pane', () => {
    for (const box of [
      { w: 282, h: 216 },
      { w: 175, h: 328 },
      { w: 1152, h: 104 },
      { w: 572, h: 216 },
    ]) {
      expect(figuresAs(box, hero, month)).toBeUndefined();
    }
    expect(figuresAs({ w: 282, h: 328 }, hero, [])).toBeUndefined();
  });
});

describe('schedule', () => {
  const day = [62, 62, 62, 62, 62, 62, 68, 70, 70, ...Array(8).fill(68), 70, 72, 72, 70, 68, 66, 64];

  it('joins equal hours into blocks', () => {
    const blocks = scheduleBlocks(day);
    expect(blocks).toHaveLength(10);
    expect(blocks[0]).toEqual({ from: 0, to: 360, value: 62 });
    expect(blockAt(blocks, 18 * 60 + 5)?.value).toBe(72);
  });

  it('says what comes next, over midnight too', () => {
    const blocks = scheduleBlocks(day);
    expect(changesAfter(blocks, 18 * 60 + 5)[0]).toEqual({ at: 20 * 60, value: 70 });
    // 23:30: the next change is at midnight, tomorrow.
    expect(changesAfter(blocks, 23 * 60 + 30)[0]).toEqual({ at: 24 * 60, value: 62 });
  });

  it('does not call midnight a change when nothing changes', () => {
    const night = scheduleBlocks([60, ...Array(22).fill(68), 60]);
    expect(changesAfter(night, 23 * 60 + 30)[0]).toEqual({ at: 25 * 60, value: 68 });
    expect(changesAfter(scheduleBlocks(Array(24).fill(68)), 600)).toEqual([]);
  });

  it('takes half hours, and leaves a hole where there is no number', () => {
    expect(scheduleBlocks(Array(48).fill(20))).toEqual([{ from: 0, to: 1440, value: 20 }]);
    expect(scheduleBlocks([20, 'off', 20, 20]).map((b) => b.from)).toEqual([0, 720]);
    expect(scheduleBlocks('20')).toEqual([]);
  });
});

describe('energy diagram', () => {
  it('stays inside its box at every size a pane has', () => {
    for (const [w, h] of [
      [151, 88],
      [312, 60],
      [312, 132],
      [440, 64],
      [440, 168],
      [440, 280],
    ]) {
      for (const n of [1, 2, 3]) {
        const g = flowGeometry({ w, h }, n);
        for (const p of g.places) {
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y + g.boxH).toBeLessThanOrEqual(h);
        }
        expect(g.boxX).toBeGreaterThan(g.homeW + 20);
        for (let i = 1; i < n; i += 1)
          expect(g.places[i].y - g.places[i - 1].y).toBeGreaterThanOrEqual(g.boxH);
      }
    }
  });

  it('knows when the boxes do not fit', () => {
    expect(flowFits(60, 3)).toBe(true);
    expect(flowFits(32, 3)).toBe(false);
  });

  it('runs a bigger flow thicker and faster, never faster than two seconds', () => {
    expect(pipeWidth(0.6, 48)).toBeGreaterThan(pipeWidth(0.1, 48));
    expect(flowSeconds(0.05)).toBe(6);
    expect(flowSeconds(1)).toBe(2);
    expect(flowSeconds(4)).toBe(2);
  });
});

describe('the mix in words', () => {
  const source = (label: string, value: number): SankeyReading => ({
    entityId: `sensor.${label.toLowerCase()}`,
    label,
    value,
    unit: 'kW',
  });

  it('knows a source by its name, then by its id, and takes a role over both', () => {
    expect(roleOf({ label: 'SOLAR', entityId: 'sensor.a' })).toBe('solar');
    expect(roleOf({ label: 'Roof', entityId: 'sensor.pv_power' })).toBe('solar');
    expect(roleOf({ label: 'Powerwall', entityId: 'sensor.a' })).toBe('battery');
    expect(roleOf({ label: 'Generator', entityId: 'sensor.gen' })).toBe('other');
    expect(roleOf({ label: 'Solar', entityId: 'sensor.a', role: 'grid' })).toBe('grid');
  });

  it('puts the biggest part first and leaves meter noise out', () => {
    const parts = mixOf([source('GRID', 1.8), source('SOLAR', 3.2), source('BATTERY', 0.01)]);
    expect(mixText(parts)).toBe('64% solar, 36% grid');
    expect(mixText(parts, 1)).toBe('64% solar');
  });

  it('says one source as a sentence, and nothing as nothing', () => {
    expect(mixText(mixOf([source('GRID', 2)]))).toBe('all from the grid');
    expect(mixText(mixOf([source('GENERATOR', 2)]))).toBe('all from generator');
    expect(mixText(mixOf([source('GRID', 0)]))).toBe('');
  });
});

describe('sankey labels', () => {
  it('leaves names where they are when they have the room', () => {
    expect(spreadLabels([20, 80, 150], 20, 168)).toEqual([20, 80, 150]);
  });

  it('moves them apart, and never out of the pane', () => {
    const at = spreadLabels([150, 158, 163, 166], 20, 168);
    expect(at).toEqual([98, 118, 138, 158]);
    expect(spreadLabels([1, 2, 3], 20, 168)).toEqual([10, 30, 50]);
  });

  it('folds the smallest loads into one and keeps the total', () => {
    const load = (label: string, value: number) => ({ entityId: label, label, value, unit: 'kW' });
    const nodes = [load('a', 3), load('b', 0.2), load('c', 2), load('d', 0.3)];
    const folded = foldSmall(nodes, 3);
    expect(folded.map((n) => n.label)).toEqual(['a', 'c', 'Other']);
    expect(folded[2].value).toBeCloseTo(0.5);
    expect(foldSmall(nodes, 4)).toEqual(nodes);
  });
});
