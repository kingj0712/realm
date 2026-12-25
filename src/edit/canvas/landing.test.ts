import { describe, expect, it } from 'vitest';
import { hasOverlaps, type GridItem } from '../../layout/grid';
import { STEP_Y } from './geometry';
import { dropHeld, insertHeld, landAt, landSection, nearestRow, type Landing } from './landing';
import type { Piece } from '../../layout/sections';
import { drawing, panes, rectOf } from './testPanes';

const stepX = 1376 / 12;

// Hold `ids` with the pointer in the middle of the first one, which is moved by (dx, dy)
// cells from where it stands.
function hold(items: readonly Piece[], ids: string, dx: number, dy: number): Landing {
  const rects = [...ids].map((id) => items.find((it) => it.id === id)!);
  const [lead] = rects;
  const question = {
    items,
    held: { rects, lead: lead.id },
    at: { x: lead.x + dx, y: lead.y + dy },
    pointer: { x: lead.x + dx + lead.w / 2, y: lead.y + dy + lead.h / 2 },
    cols: 12,
    stepX,
  };
  return landAt(question) ?? nearestRow(question);
}
// Something of w by h that is not on the canvas yet, held in its middle.
function bring(
  items: readonly Piece[],
  w: number,
  h: number,
  x: number,
  y: number,
  uses?: (id: string) => boolean,
) {
  const fresh: GridItem = { id: 'new', x: 0, y: 0, w, h };
  const question = {
    items,
    held: { rects: [fresh], lead: 'new' },
    at: { x: x - w / 2, y: y - h / 2 },
    pointer: { x, y },
    cols: 12,
    stepX,
    uses,
  };
  return landAt(question) ?? nearestRow(question);
}
const at = (landing: Landing) => ('rects' in landing ? landing.rects.map((r) => [r.x, r.y]) : null);

describe('a free place', () => {
  const items = panes('ab.c', 'dddd');

  it('does not have to be hit exactly', () => {
    for (const [dx, dy] of [
      [6, 0],
      [5.3, 0.9],
      [6.8, -0.4],
    ]) {
      const landing = hold(items, 'a', dx, dy);
      expect(landing.kind).toBe('free');
      expect(at(landing)).toEqual([[6, 0]]);
    }
  });

  it('is its own place when it has hardly been moved', () => {
    const landing = hold(items, 'a', 0.4, 0.6);
    expect(at(landing)).toEqual([[0, 0]]);
    expect(dropHeld(items, landing, 12)).toBe(items);
  });

  it('under the last pane lines up with it', () => {
    expect(at(hold(items, 'a', 3.4, 9.2))).toEqual([[3, 8]]);
    // Also when it is held much further down: that would leave a band of nothing.
    expect(at(hold(items, 'a', 3, 40))).toEqual([[3, 8]]);
    // On an empty tab that is the top.
    expect(at(bring([], 3, 4, 5, 12))).toEqual([[3, 0]]);
  });
});

describe('two panes trade places', () => {
  it('when each fits where the other stands', () => {
    const items = panes('abcd');
    const landing = hold(items, 'a', 6, 0);
    expect(landing).toMatchObject({ kind: 'swap', with: 'c' });
    const next = dropHeld(items, landing, 12);
    expect(rectOf(next, 'a')).toEqual([6, 0, 3, 4]);
    expect(rectOf(next, 'c')).toEqual([0, 0, 3, 4]);
  });

  it('of two sizes only where they fill the same rows afterwards', () => {
    // Side by side they change their order, and nothing is open.
    const row = panes('abbc');
    const landing = hold(row, 'a', 4.5, 0);
    expect(landing).toMatchObject({ kind: 'swap', with: 'b' });
    expect(drawing(dropHeld(row, landing, 12))).toBe(drawing(panes('bbac')));
    const column = panes('acde', 'bcde', 'bcde');
    expect(drawing(dropHeld(column, hold(column, 'b', 0, -5), 12))).toBe(
      drawing(panes('bcde', 'bcde', 'acde')),
    );
  });

  it('never when that would leave a hole and send the other one to the end of the page', () => {
    const items = panes('aabc', 'aade', 'H', 'fghi');
    // Somebody holds a small pane over a big one far above: up there, and not in its place.
    const landing = hold(items, 'f', 1.5, -9.5);
    expect(landing).toMatchObject({ kind: 'row' });
    expect(rectOf(dropHeld(items, landing, 12), 'a')).toEqual([0, 4, 6, 8]);
    expect(hold(panes('a.bb'), 'a', 7, 0).kind).toBe('row');
  });

  it('never with a header', () => {
    const items = panes('H', 'abcd');
    expect(hold(items, 'a', 0, -3).kind).toBe('row');
  });
});

describe('a new row', () => {
  const items = panes('H', 'abcd', 'H', 'efgh');

  it('opens where a header or a gutter is under the pointer', () => {
    // The upper half of the second header: the end of the section above it.
    const landing = hold(items, 'e', 0, -3.8);
    expect(landing).toMatchObject({ kind: 'row', y: 6, rows: 4 });
    const next = dropHeld(items, landing, 12);
    expect(rectOf(next, 'e')).toEqual([0, 6, 3, 4]);
    expect(rectOf(next, 'H2')).toEqual([0, 10, 12, 2]);
    expect(rectOf(next, 'f')).toEqual([3, 12, 3, 4]);
    expect(hasOverlaps(next)).toBe(false);
  });

  it('takes the row the pane had to itself with it', () => {
    const alone = panes('H', 'abcd', 'H', 'e...', 'fghi');
    const next = dropHeld(alone, hold(alone, 'e', 0, -3.8), 12);
    expect(rectOf(next, 'e')).toEqual([0, 6, 3, 4]);
    expect(rectOf(next, 'f')).toEqual([0, 12, 3, 4]);
    // The other way round as well: what is above the new row closes.
    const down = panes('a...', 'bcde', 'fghi');
    const after = dropHeld(down, hold(down, 'a', 0, 6), 12);
    expect(drawing(after)).toBe(
      drawing([...panes('bcde', 'a...', 'fghi')].sort((x, y) => (x.id < y.id ? -1 : 1))),
    );
  });

  it('uses the empty rows that are there', () => {
    const gap = panes('abcd', 'H', 'e...').map((it) => (it.y >= 4 ? { ...it, y: it.y + 2 } : it));
    const landing = hold(gap, 'e', 0, -4.6);
    expect(landing).toMatchObject({ kind: 'row', y: 4, rows: 2 });
  });

  it('is the only way into a full dashboard for something new', () => {
    const landing = bring(items, 6, 4, 5, 6.4);
    expect(landing).toMatchObject({ kind: 'row', y: 6, rows: 4 });
    const fresh = { id: 'new', type: 'TankTile', x: 0, y: 0, w: 6, h: 4 };
    const next = insertHeld(items, [fresh], landing);
    expect(next).toHaveLength(items.length + 1);
    expect(hasOverlaps(next)).toBe(false);
    expect(rectOf(next, 'H2')[1]).toBe(10);
  });
});

it('goes between the two closest bands when it cannot stand where it is held', () => {
  const items = panes('H', 'aabc', 'aade', 'ffff');
  const above = hold(items, 'c', -7, 1);
  expect(above).toMatchObject({ kind: 'row', y: 2 });
  expect(hasOverlaps(dropHeld(items, above, 12))).toBe(false);
  expect(hold(items, 'c', -7, 5)).toMatchObject({ kind: 'row', y: 10 });
});

it('several panes keep their places to each other, and never trade', () => {
  const items = panes('ab..', 'cdef', '....');
  const landing = hold(items, 'ab', 6.2, 0.3);
  expect(at(landing)).toEqual([
    [6, 0],
    [9, 0],
  ]);
  expect(hold(items, 'ab', 0, 4).kind).toBe('row');
});

it('a pane that can take it wins over every place', () => {
  const items = panes('ab..');
  expect(bring(items, 3, 4, 4, 2, (id) => id === 'b')).toEqual({ kind: 'use', id: 'b' });
  expect(bring(items, 3, 4, 4, 2, () => false).kind).not.toBe('use');
});

describe('a section', () => {
  const items = panes('H', 'abcd', 'efgh', 'H', 'ijkl', 'H', 'm...');

  it('lands on the nearest edge between two sections', () => {
    expect(landSection(items, 1, 12)).toEqual({ kind: 'section', before: 'H1', y: 0 });
    expect(landSection(items, 9, 12)).toEqual({ kind: 'section', before: 'H2', y: 10 });
    expect(landSection(items, 90, 12)).toEqual({ kind: 'section', before: null, y: 22 });
  });

  it('is at home on both of its own edges', () => {
    expect(landSection(items, 10, 12, 'H2')).toMatchObject({ before: 'H2' });
    expect(landSection(items, 16, 12, 'H2')).toMatchObject({ before: 'H2' });
    expect(dropHeld(items, landSection(items, 16, 12, 'H2'), 12, 'H2')).toBe(items);
  });

  it('goes with everything in it', () => {
    const next = dropHeld(items, landSection(items, 22, 12, 'H1'), 12, 'H1');
    expect(rectOf(next, 'H2')).toEqual([0, 0, 12, 2]);
    expect(rectOf(next, 'e')).toEqual([0, 18, 3, 4]);
    expect(hasOverlaps(next)).toBe(false);
  });
});

it('a few thousand drops on made-up dashboards: nothing overlaps, nobody is lost', () => {
  // Always the same numbers, so a failure can be looked at.
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 16807) % 2147483647;
    return seed % n;
  };
  const LINES = ['abcd', 'eefg', 'e.hh', 'iiii', 'j.k.', 'mnoo', 'mnpq', 'H'];
  const seen = new Set<string>();
  for (let n = 0; n < 4000; n++) {
    const lines = Array.from({ length: 2 + random(5) }, () => LINES[random(LINES.length)]);
    // A letter only means one pane.
    const items = panes(
      ...lines.map((line, i) =>
        line === 'H'
          ? line
          : line.replace(/\w/g, (c) => String.fromCodePoint(c.codePointAt(0)! + 200 * (i + 1))),
      ),
    );
    const lead = items[random(items.length)];
    if (lead.w === 12 && lead.type === 'HeaderTile') continue;
    const landing = hold(items, lead.id, random(200) / 10 - 10, random(400) / 10 - 20);
    seen.add(landing.kind);
    const next = dropHeld(items, landing, 12);
    expect(next.map((it) => it.id)).toEqual(items.map((it) => it.id));
    expect(hasOverlaps(next), `${lines.join('/')} ${lead.id} ${JSON.stringify(landing)}`).toBe(false);
    expect(next.every((it) => it.x >= 0 && it.y >= 0 && it.x + it.w <= 12)).toBe(true);
  }
  expect([...seen].sort()).toEqual(['free', 'row', 'swap']);
});

it('answers fast enough for every frame of a drag', () => {
  const lines = Array.from({ length: 40 }, (_, i) =>
    [0, 1, 2, 3].map((k) => String.fromCodePoint(5000 + i * 4 + k)).join(''),
  );
  const items = panes(...lines);
  const start = performance.now();
  for (let i = 0; i < 100; i++) hold(items, items[0].id, 5, i);
  // 160 panes. A frame has 16 ms and most of it is not ours.
  expect((performance.now() - start) / 100).toBeLessThan(4);
  expect(STEP_Y).toBe(28);
});
