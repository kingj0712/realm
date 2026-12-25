import { describe, expect, it } from 'vitest';
import { bigHouse } from '../../house/fixtures';
import { buildHome, layOutHome } from '../sections';
import {
  NO_CHOICE,
  chosen,
  isOn,
  panesOn,
  planWords,
  someOf,
  tickPane,
  tickSections,
  tickedOf,
} from './choice';

const plan = buildHome(bigHouse());
const tabNamed = (of: typeof plan, name: string) => of.tabs.find((tab) => tab.name === name)!;
const sectionNamed = (of: typeof plan, name: string) =>
  of.tabs.flatMap((tab) => tab.sections).find((section) => section.title === name)!;

describe('what is ticked in the house', () => {
  it('is everything but what is in no room', () => {
    const now = chosen(plan, NO_CHOICE);
    expect(now).toEqual(plan);
    expect(now.tabs.map((tab) => [tab.name, tickedOf(tab)])).toEqual([
      ['Home', 'all'],
      ['Ground floor', 'all'],
      ['First floor', 'all'],
      ['Attic floor', 'all'],
      ['Cellar', 'all'],
      ['Outside', 'all'],
      ['Not in a room', 'none'],
    ]);
    // The words are about what is made, to the pane.
    const made = layOutHome(now, () => '');
    const headers = made.flatMap((tab) => tab.items).filter((item) => item.type === 'HeaderTile').length;
    const all = made.reduce((sum, tab) => sum + tab.items.length, 0);
    expect(planWords(now)).toBe(`${made.length} tabs, ${headers} sections, ${all - headers} panes`);
  });

  it('takes out a room and a whole floor, and puts them back', () => {
    const kitchen = sectionNamed(plan, 'Kitchen');
    const without = tickSections(NO_CHOICE, [kitchen], false);
    const now = chosen(plan, without);
    expect(tickedOf(tabNamed(now, 'Ground floor'))).toBe('some');
    expect(isOn(sectionNamed(now, 'Kitchen'))).toBe(false);

    const none = chosen(plan, tickSections(NO_CHOICE, tabNamed(plan, 'Ground floor').sections, false));
    expect(tickedOf(tabNamed(none, 'Ground floor'))).toBe('none');
    expect(layOutHome(none, () => '').map((tab) => tab.name)).not.toContain('Ground floor');

    expect(chosen(plan, tickSections(without, [sectionNamed(now, 'Kitchen')], true))).toEqual(plan);
  });

  it('puts in what is only offered', () => {
    const tab = tabNamed(plan, 'Not in a room');
    const now = chosen(plan, tickSections(NO_CHOICE, tab.sections, true));
    expect(tickedOf(tabNamed(now, 'Not in a room'))).toBe('all');
    expect(layOutHome(now, () => '').at(-1)?.name).toBe('Not in a room');
  });

  it('is a room without a tick when every pane of it was taken out, and ticking it means all of it', () => {
    const toilet = sectionNamed(plan, 'Guest toilet');
    let choice = NO_CHOICE;
    for (const pane of panesOn(toilet)) choice = tickPane(choice, toilet.id, pane.id, false);
    const empty = chosen(plan, choice);
    expect(isOn(sectionNamed(empty, 'Guest toilet'))).toBe(false);
    expect(tickedOf(tabNamed(empty, 'Ground floor'))).toBe('some');
    choice = tickSections(choice, [sectionNamed(empty, 'Guest toilet')], true);
    expect(chosen(plan, choice)).toEqual(plan);
  });

  it('keeps the panes somebody chose while the room is out', () => {
    const kitchen = sectionNamed(plan, 'Kitchen');
    const [first] = panesOn(kitchen);
    const spare = kitchen.panes.find((pane) => !pane.checked)!;
    let choice = tickPane(tickPane(NO_CHOICE, kitchen.id, first.id, false), kitchen.id, spare.id, true);
    choice = tickSections(choice, [kitchen], false);
    choice = tickSections(choice, [sectionNamed(chosen(plan, choice), 'Kitchen')], true);
    const on = panesOn(sectionNamed(chosen(plan, choice), 'Kitchen')).map((pane) => pane.id);
    expect(on).toContain(spare.id);
    expect(on).not.toContain(first.id);
  });
});

it('says some names in a line', () => {
  expect(someOf([])).toBe('');
  expect(someOf(['Attic'])).toBe('Attic');
  expect(someOf(['Attic', 'Loft'])).toBe('Attic and Loft');
  expect(someOf(['A', 'B', 'C', 'D'])).toBe('A, B, C and D');
  expect(someOf(['A', 'B', 'C', 'D', 'E', 'F'])).toBe('A, B, C, D and 2 more');
  expect(someOf(['A', 'B', 'C'], 2)).toBe('A, B and 1 more');
});
