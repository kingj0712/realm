import { expect, it } from 'vitest';
import { panes } from '../edit/canvas/testPanes';
import { showcaseLayout, welcomeLayout } from '../edit/sampleLayouts';
import { sectionOf, sectionsOf } from './sections';

const HOUSE = panes('aabc', 'H', 'defg', 'hh..', 'H', 'ijkk');

it('reads the sections from the rows', () => {
  const read = sectionsOf(HOUSE).map((s) => [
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
  expect(sectionsOf([])).toEqual([]);
  expect(sectionsOf(showcaseLayout())).toHaveLength(7);
});

it('does not take a narrow header for a section', () => {
  const cards = [{ id: 'n', type: 'HeaderTile', x: 0, y: 0, w: 4, h: 5 }];
  expect(sectionsOf(cards).map((s) => s.header)).toEqual([null]);
  // On a narrow screen everything across is wide.
  expect(sectionsOf(cards, 4).map((s) => s.header?.id)).toEqual(['n']);
  // The cards of the old Welcome tab.
  const welcome = sectionsOf(welcomeLayout()).flatMap((s) => s.header ?? []);
  expect(welcome.every((h) => h.w === 12)).toBe(true);
});

it('knows which one a pane is in', () => {
  const sections = sectionsOf(HOUSE);
  expect(sectionOf(sections, 'e')).toBe(sections[1]);
  expect(sectionOf(sections, 'H2')).toBe(sections[2]);
  expect(sectionOf(sections, 'nobody')).toBeNull();
});
