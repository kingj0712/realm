import { describe, expect, it } from 'vitest';
import type { LayoutItem, SizeClass } from '../types';
import { LOOKS } from '../looks';
import { dice, faults } from './fixtures';
import { packSection, type Packing, type ToPack } from './pack';

const S = ['S', 'M', 'W', 'BAND'] as const;
const M = ['M', 'S', 'L', 'W', 'BAND'] as const;
const pack = (...sizes: Array<readonly SizeClass[]>) => packSection(sizes.map((s) => ({ sizes: s })));
const sizesOf = ({ panes }: Packing) => panes.map((p) => p.size);
const itemsOf = ({ panes }: Packing): LayoutItem[] =>
  panes.map((p, i) => ({ ...p, id: `p${i}`, type: 'ValueTile', props: {} }));

describe('packing a section', () => {
  it('gives every pane the size it wants when they close the band', () => {
    expect(sizesOf(pack(S, S, S, S))).toEqual(['S', 'S', 'S', 'S']);
    expect(sizesOf(pack(S, S, M, M, M))).toEqual(['S', 'S', 'M', 'M', 'M']);
    expect(pack(S, S, M, M, M).h).toBe(8);
  });

  it('stacks two small ones beside a regular one', () => {
    expect(pack(S, S, M, M, M).panes.slice(0, 3)).toMatchObject([
      { x: 0, y: 0 },
      { x: 0, y: 4 },
      { x: 3, y: 0 },
    ]);
  });

  it('widens one of three', () => {
    const three = pack(['S', 'W', 'BAND'], ['S', 'W', 'BAND'], ['S', 'W', 'BAND']);
    expect(sizesOf(three)).toEqual(['W', 'S', 'S']);
    expect(three.h).toBe(4);
    // The one that gets the most out of it, also when it was not the first.
    const second = pack(['S', 'M', 'BAND', 'W'], ['S', 'W', 'BAND'], ['S', 'M', 'BAND', 'W']);
    expect(second.panes[1]).toMatchObject({ size: 'W', x: 0 });
    expect(second.panes[0]).toMatchObject({ x: 6 });
  });

  it('gives the height to a light before it gives it to a word', () => {
    // Two lamps, a window and a coffee machine: a band of eight rows, or one of four.
    const lamp = { sizes: S };
    const word = { sizes: S, isWord: true };
    const tall = packSection([word, lamp, lamp, word, { sizes: M }, { sizes: M }]);
    const sizes = tall.panes.map((p) => p.size);
    expect([sizes[0], sizes[3]]).toEqual(['S', 'S']);
    const five = packSection([lamp, word, word, lamp, { sizes: M }]);
    expect(five.panes.filter((p) => p.size === 'M' && p.h === 8).length).toBeGreaterThan(0);
    expect([five.panes[1].h, five.panes[2].h]).toEqual([4, 4]);
  });

  it('puts a wide one at the left', () => {
    const chart = pack(M, ['L', 'BANNER'], M);
    expect(chart.panes[1]).toMatchObject({ size: 'L', x: 0 });
    expect(chart.panes.map((p) => p.x)).toEqual([6, 0, 9]);
  });

  it('gives a lone pane the whole width', () => {
    expect(sizesOf(pack(S))).toEqual(['BAND']);
    expect(sizesOf(pack(['L', 'M', 'BANNER']))).toEqual(['BANNER']);
    // Also one of a type nobody knows.
    expect(sizesOf(pack(['S']))).toEqual(['BAND']);
  });

  it('is nothing for nothing', () => {
    expect(packSection([])).toEqual({ panes: [], h: 0, cost: 0 });
  });

  it('closes every band for any panes, with sizes they have', () => {
    const all: ToPack[] = LOOKS.filter((look) => look.type !== 'HeaderTile').map(({ sizes }) => ({ sizes }));
    for (let seed = 0; seed < 4000; seed++) {
      const { below, one } = dice(seed);
      const panes = Array.from({ length: 1 + below(seed % 50 === 0 ? 40 : 14) }, () => one(all));
      const packing = packSection(panes);
      expect(faults(itemsOf(packing)), `seed ${seed}`).toEqual([]);
      packing.panes.forEach((pane, i) => expect(panes[i].sizes, `seed ${seed}`).toContain(pane.size));
      expect(Number.isFinite(packing.cost)).toBe(true);
    }
  }, 60_000);

  it('gives most panes what they want', () => {
    const all = LOOKS.filter((look) => look.type !== 'HeaderTile');
    let wanted = 0;
    let count = 0;
    for (let seed = 0; seed < 500; seed++) {
      const { below, one } = dice(seed);
      const panes = Array.from({ length: 5 + below(4) }, () => one(all));
      packSection(panes).panes.forEach((pane, i) => {
        count += 1;
        if (pane.size === panes[i].sizes[0]) wanted += 1;
      });
    }
    expect(wanted / count).toBeGreaterThan(0.7);
  });
});
