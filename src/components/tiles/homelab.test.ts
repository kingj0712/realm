import { describe, expect, it } from 'vitest';
import { lineNames, planHosts, printNames } from './homelab';

// Bodies of the pane sizes at 1440: S, M, T, W, L, XL, and a phone half pane.
const S = [312, 64] as const;
const M = [312, 168] as const;
const T = [312, 280] as const;
const W = [656, 64] as const;
const L = [656, 168] as const;
const XL = [656, 280] as const;
const PHONE = [151, 168] as const;

const plan = ([width, height]: readonly [number, number], count: number, disks = true) =>
  planHosts({ width, height, count, disks });

describe('planHosts', () => {
  it('gives three hosts a block each in a regular pane', () => {
    expect(plan(M, 3)).toMatchObject({ form: 'block', metrics: 2, columns: 1 });
    // And their disks where there is the height for them.
    expect(plan(T, 3)).toMatchObject({ form: 'card', metrics: 3, columns: 1 });
  });

  it('gives a host on its own its day', () => {
    expect(plan(M, 1)).toMatchObject({ form: 'card', metrics: 3, beside: false });
    expect(plan(M, 1).trendPx).toBeGreaterThanOrEqual(54);
    // In a wide pane beside the meters, or they would be 570px long.
    expect(plan(L, 1)).toMatchObject({ beside: true, trendPx: 168 });
    expect(plan(W, 1)).toMatchObject({ beside: true, metrics: 2, trendPx: 64 });
  });

  it('puts them in columns when the pane is wide', () => {
    expect(plan(L, 3)).toMatchObject({ form: 'card', columns: 3, metrics: 3 });
    expect(plan(L, 7)).toMatchObject({ form: 'card', columns: 4, metrics: 2, trendPx: 0 });
    expect(plan(W, 3)).toMatchObject({ form: 'card', columns: 3, metrics: 2 });
    expect(plan(XL, 3).trendPx).toBeGreaterThan(plan(L, 3).trendPx);
  });

  it('falls back to a line each before it leaves anybody out', () => {
    expect(plan(S, 3)).toMatchObject({ form: 'line', rowPx: 20 });
    expect(plan(M, 7)).toMatchObject({ form: 'line', rowPx: 24 });
    expect(plan(W, 8)).toMatchObject({ form: 'line' });
    expect(plan(M, 4)).toMatchObject({ form: 'card', columns: 2 });
  });

  it('has a form of its own for a phone half pane', () => {
    expect(plan(PHONE, 3)).toMatchObject({ form: 'duo' });
    expect(plan(PHONE, 2)).toMatchObject({ form: 'card', columns: 1, metrics: 2 });
    expect(plan(PHONE, 5)).toMatchObject({ form: 'line' });
  });

  it('never plans more than the pane is high', () => {
    for (const [width, height] of [S, M, T, W, L, XL, PHONE]) {
      for (let count = 1; count <= 12; count += 1) {
        const p = planHosts({ width, height, count, disks: true });
        if (p.form === 'line') continue;
        const rows = Math.ceil(count / p.columns);
        const loads = p.metrics * 20;
        const px =
          p.form === 'block'
            ? loads
            : p.form === 'duo'
              ? 46
              : p.beside
                ? Math.max(p.trendPx, 20 + loads)
                : 20 + loads + (p.trendPx ? p.trendPx + 12 : 0);
        const gap = p.form === 'duo' ? 10 : 16;
        expect(rows * (px + gap) - gap, `${count} in ${width}x${height}`).toBeLessThanOrEqual(height);
      }
    }
  });
});

describe('the names of the hosts', () => {
  const NAMES = ['Home Assistant', 'NAS', 'Docker', 'Home Assistant node 4'];
  const room = (width: number) => ({ width, height: 168, count: 4, disks: true });

  it('have the width the longest one needs, and the meters give way first', () => {
    // Two meters of 80px and their gaps leave 120 of a cell.
    expect(lineNames(NAMES, room(312), 2)).toBe(120);
    expect(lineNames(['NAS', 'Docker'], room(312), 2)).toBeLessThan(72);
    // Never more than half the row.
    expect(lineNames(NAMES, room(218), 1)).toBe(109);
  });

  it('are never cut to the same letters', () => {
    const printed = printNames(NAMES, 100);
    expect(printed.slice(1, 3)).toEqual(['NAS', 'Docker']);
    expect(new Set(printed).size).toBe(4);
    expect(printed[0]).toBe('Home Assistant');
    expect(printed[3]).toMatch(/^Home.*\u2026node 4$/);
    expect(printNames(['Raspberry Pi in the attic'], 80)[0]).toMatch(/^Raspberry.*\u2026$/);
  });
});
