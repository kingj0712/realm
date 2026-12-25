// For the tests of the sections: numbers that are random and the same every time, and the
// grammar every made page has to keep.
import type { LayoutItem } from '../types';
import { bottomOf } from '../../layout/grid';
import { isSectionHeader } from '../../layout/sections';

export interface Dice {
  // 0 up to n, without n.
  below: (n: number) => number;
  one: <T>(of: readonly T[]) => T;
  some: <T>(of: readonly T[], share: number) => T[];
}

// mulberry32. A failing seed can be run again on its own.
export function dice(seed: number): Dice {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { below, one: (of) => of[below(of.length)], some: (of, share) => of.filter(() => next() < share) };
}

const at = ({ type, x, y, w, h }: LayoutItem) => `${type} ${x},${y} ${w}x${h}`;

// What is wrong with a page, empty when nothing is: a cell with nothing in it or with two
// panes, a column edge that is not at a quarter, a half that does not stand at the left or
// beside its like, a header that is not one (sampleLayouts.test.ts has the same rules).
export function faults(items: readonly LayoutItem[]): string[] {
  const out: string[] = [];
  const rows = Array.from({ length: bottomOf(items) }, () => new Array<number>(12).fill(0));
  for (const item of items) {
    const sized = isSectionHeader(item)
      ? item.w === 12 && item.h === 2
      : [3, 6, 12].includes(item.w) && [4, 8, 12].includes(item.h);
    if (!sized || item.x < 0 || item.x % 3 !== 0 || item.x + item.w > 12) out.push(at(item));
    for (let y = item.y; y < item.y + item.h; y++)
      for (let x = item.x; x < item.x + item.w; x++) rows[y][x] += 1;
    if (item.w === 6 && item.x !== 0) {
      const twin = items.some((o) => o.w === 6 && o.x === 0 && o.y === item.y && o.h === item.h);
      if (!twin) out.push(`${at(item)} is a half in the middle`);
    }
  }
  rows.forEach((row, y) => {
    if (row.some((n) => n !== 1)) out.push(`row ${y}: ${row.join('')}`);
  });
  if (new Set(items.map((item) => item.id)).size !== items.length) out.push('the same id twice');
  return out;
}
