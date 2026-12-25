import { describe, expect, it } from 'vitest';
import type { DashboardState, Tab } from '../../state';
import { withOrder } from '../../layout/phoneOrder';
import type { LayoutItem } from '../types';
import { changeBetween, doing, done } from './changes';
import { insertHeld } from './landing';
import { moveSection } from './sections';
import { panes } from './testPanes';

const items = (...lines: string[]): LayoutItem[] =>
  panes(...lines).map((it) => ({
    ...it,
    props: it.type === 'HeaderTile' ? { text: `Title ${it.id}` } : { label: it.id },
  }));
const PAGE = items('H', 'abcd', 'H', 'eeff');
const tab = (list: LayoutItem[], id = 'home', name = 'Home'): Tab => ({
  id,
  name,
  items: list,
  alarmEntities: [],
});
const doc = (...tabs: Tab[]): DashboardState => ({ version: 5, activeTabId: tabs[0].id, tabs });
const between = (before: DashboardState, after: DashboardState) => {
  const change = changeBetween(before, after);
  return change && doing(change);
};
const after = (change: (list: LayoutItem[]) => LayoutItem[]) =>
  between(doc(tab(PAGE)), doc(tab(change(PAGE))));
const one = (id: string, more: Partial<LayoutItem>) => (list: LayoutItem[]) =>
  list.map((it) => (it.id === id ? { ...it, ...more } : it));

describe('what a step did', () => {
  it('to one pane', () => {
    expect(after((list) => list.filter((it) => it.id !== 'b'))).toBe('delete b');
    expect(after((list) => [...list, { ...list[1], id: 'n', props: { label: 'New' } }])).toBe('add New');
    expect(after(one('a', { type: 'GaugeTile' }))).toBe('change the look of a');
    expect(after(one('a', { props: { label: 'Mine' } }))).toBe('change Mine');
    expect(after(one('a', { w: 6 }))).toBe('resize a');
    expect(after(one('d', { x: 0, y: 14 }))).toBe('move d');
    expect(after((list) => list)).toBeNull();
    // Written again, and the same.
    expect(after((list) => list.map((it) => ({ ...it, props: { ...it.props } })))).toBeNull();
  });

  it('names what was in the hand, and not what made room for it', () => {
    const landing = { kind: 'row', y: 6, rows: 4, rects: [{ id: 'a', x: 0, y: 6, w: 3, h: 4 }] } as const;
    const moved = insertHeld(
      PAGE.filter((it) => it.id !== 'a'),
      [PAGE.find((it) => it.id === 'a')!],
      { ...landing, rects: [...landing.rects] },
    );
    expect(after(() => moved)).toBe('move a');
  });

  it('names what went into a gap beside its old place', () => {
    const gap = items('H', 'ab..', 'cd..');
    const moved = gap.map((it) => (it.id === 'b' ? { ...it, x: 6 } : it));
    expect(between(doc(tab(gap)), doc(tab(moved)))).toBe('move b');
  });

  it('to a section, and to several panes', () => {
    expect(after((list) => list.filter((it) => !['H2', 'e', 'f'].includes(it.id)))).toBe(
      'delete Title H2 and its 2 panes',
    );
    expect(after((list) => list.filter((it) => !['b', 'e'].includes(it.id)))).toBe('delete 2 panes');
    expect(after((list) => moveSection(list, 'H2', 'H1', 12))).toBe('move Title H2 and its 2 panes');
  });

  it('to the order on a phone', () => {
    const order = ['H1', 'c', 'a', 'b', 'd', 'H2', 'e', 'f'];
    expect(after((list) => withOrder(list, 'xs', order))).toBe('move c');
    const down = ['H1', 'b', 'c', 'd', 'H2', 'e', 'f', 'a'];
    expect(after((list) => withOrder(list, 'xs', down))).toBe('move a');
  });

  it('to the tabs', () => {
    const home = doc(tab(PAGE));
    const garage = tab(items('x...'), 'g', 'Garage');
    expect(between(home, doc(tab(PAGE), garage))).toBe('add the tab Garage');
    expect(between(doc(tab(PAGE), garage), home)).toBe('delete the tab Garage');
    expect(between(home, doc(tab(PAGE, 'home', 'House')))).toBe('rename the tab House');
    expect(between(doc(tab([])), doc(garage, tab(PAGE, 'u', 'Up')))).toBe('add 2 tabs');
    expect(between(home, doc(garage))).toBe('replace the dashboard');
    const alarms = { ...tab(PAGE), alarmEntities: ['binary_sensor.leak'] };
    expect(between(home, doc(alarms))).toBe('change the alarms of Home');
    const [a, ...rest] = PAGE.filter((it) => it.type !== 'HeaderTile');
    const went = changeBetween(
      doc(tab([a, ...rest]), garage),
      doc(tab(rest), { ...garage, items: [...garage.items, { ...a, y: 4 }] }),
    )!;
    expect(done(went)).toBe('moved a');
  });
});
