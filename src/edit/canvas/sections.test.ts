import { expect, it } from 'vitest';
import { hasOverlaps } from '../../layout/grid';
import {
  cleanBreaks,
  closeRows,
  moveSection,
  openRows,
  sectionsOf,
  stepSection,
  withSection,
} from './sections';
import { drawing, panes, rectOf } from './testPanes';

const HOUSE = panes('aabc', 'H', 'defg', 'hh..', 'H', 'ijkk');

it('reads the sections from the rows', () => {
  const read = sectionsOf(HOUSE, 12).map((s) => [
    s.header?.id ?? null,
    s.items.map((i) => i.id).join(''),
    s.top,
    s.bottom,
  ]);
  expect(read).toEqual([
    [null, 'abc', 0, 4],
    ['H1', 'H1defgh', 4, 14],
    ['H2', 'H2ijk', 14, 20],
  ]);
  expect(sectionsOf([], 12)).toEqual([]);
});

it('does not take a narrow header for a section', () => {
  const cards = [{ id: 'n', type: 'HeaderTile', x: 0, y: 0, w: 4, h: 5 }];
  expect(sectionsOf(cards, 12).map((s) => s.header)).toEqual([null]);
});

it('moves a section with everything in it, and nothing overlaps', () => {
  const up = moveSection(HOUSE, 'H2', 'H1', 12);
  expect(rectOf(up, 'H2')).toEqual([0, 4, 12, 2]);
  expect(rectOf(up, 'k')).toEqual([6, 6, 6, 4]);
  expect(rectOf(up, 'H1')).toEqual([0, 10, 12, 2]);
  expect(hasOverlaps(up)).toBe(false);
  // And back.
  expect(drawing(moveSection(up, 'H2', null, 12))).toBe(drawing(HOUSE));
});

it('gives the same list back when the section stays where it is', () => {
  expect(moveSection(HOUSE, 'H1', 'H2', 12)).toBe(HOUSE);
  expect(moveSection(HOUSE, 'H1', 'H1', 12)).toBe(HOUSE);
  expect(moveSection(HOUSE, 'H2', null, 12)).toBe(HOUSE);
});

it('knows the step up and down, and where there is none', () => {
  const three = panes('H', 'a...', 'H', 'b...', 'H', 'c...');
  expect(stepSection(three, 'H1', -1, 12)).toBeUndefined();
  expect(stepSection(three, 'H1', 1, 12)).toBe('H3');
  expect(stepSection(three, 'H2', 1, 12)).toBeNull();
  expect(stepSection(three, 'H3', 1, 12)).toBeUndefined();
  expect(stepSection(three, 'H3', -1, 12)).toBe('H2');
});

it('opens and closes rows', () => {
  expect(cleanBreaks(panes('ab', 'ac'))).toEqual([0, 8]);
  const open = openRows(HOUSE, 4, 6);
  expect(rectOf(open, 'H1')[1]).toBe(10);
  expect(rectOf(open, 'a')[1]).toBe(0);
  expect(drawing(closeRows(open, [{ id: 'x', x: 0, y: 4, w: 12, h: 6 }]))).toBe(drawing(HOUSE));
  // Rows something still stands in stay.
  expect(closeRows(HOUSE, HOUSE)).toEqual(HOUSE);
  // So do empty rows nobody has just left.
  expect(drawing(closeRows(open, [HOUSE[0]]))).toBe(drawing(open));
});

it('a header alone stands for its section, with others it is one of them', () => {
  expect(withSection(HOUSE, ['H2'], 12).map((i) => i.id)).toEqual(['H2', 'i', 'j', 'k']);
  expect(withSection(HOUSE, ['H2', 'a'], 12).map((i) => i.id)).toEqual(['a', 'H2']);
});
