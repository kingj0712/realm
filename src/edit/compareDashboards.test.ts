import { describe, expect, it } from 'vitest';
import { LAYOUT_VERSION, type DashboardState } from '../state/model';
import { withOrder } from '../layout/phoneOrder';
import { moveSection } from './canvas/sections';
import { bothSides, differences, shortList } from './compareDashboards';
import type { LayoutItem } from './types';

const tile = (id: string, x = 0): LayoutItem => ({ id, type: 'ValueTile', x, y: 0, w: 3, h: 4, props: {} });
const base = (): DashboardState => ({
  version: LAYOUT_VERSION,
  tabs: [
    { id: 'home', name: 'Home', items: [tile('a'), tile('b', 3), tile('c', 6)], alarmEntities: [] },
    { id: 'garage', name: 'Garage', items: [tile('d')], alarmEntities: [] },
  ],
  activeTabId: 'home',
});
const changed = (change: (doc: DashboardState) => void): DashboardState => {
  const doc = base();
  change(doc);
  return doc;
};
const since = (change: (doc: DashboardState) => void) => differences(base(), changed(change), 'since');

describe('what is different', () => {
  it('names a renamed tab, which no count shows', () => {
    expect(since((d) => (d.tabs[0].name = 'Our house'))).toEqual(['Tab "Our house" instead of "Home"']);
  });

  it('counts panes per tab, each once', () => {
    const lines = since((d) => {
      d.tabs[0].items = [
        tile('a', 9),
        { ...tile('b', 9), props: { label: 'Door' } },
        tile('new'),
        tile('n2'),
      ];
      d.tabs[1].items[0].h = 8;
    });
    expect(lines).toEqual(['Home: 2 panes added, 1 removed, 1 moved, 1 changed', 'Garage: 1 pane moved']);
  });

  it('sees tabs come, go and change places', () => {
    expect(since((d) => d.tabs.push({ id: 'barn', name: 'Barn', items: [tile('x')] }))).toEqual([
      'Tab "Barn" added',
    ]);
    expect(since((d) => d.tabs.pop())).toEqual(['Tab "Garage" removed']);
    expect(since((d) => d.tabs.reverse())).toEqual(['Tabs in another order']);
  });

  it('sees other alarms, and nothing where there is nothing', () => {
    expect(since((d) => (d.tabs[1].alarmEntities = ['sensor.leak']))).toEqual(['Garage: other alarms']);
    // Which tab is open belongs to the device, and a missing list is an empty one.
    expect(
      since((d) => {
        d.activeTabId = 'garage';
        delete d.tabs[0].alarmEntities;
      }),
    ).toEqual([]);
  });

  it('does not claim that something was done when only the other version is known', () => {
    const lines = differences(
      base(),
      changed((d) => {
        d.tabs[0].items.pop();
        d.tabs[1] = { id: 'barn', name: 'Barn', items: [] };
      }),
      'against',
    );
    expect(lines).toEqual(['Tab "Barn" only here', 'Tab "Garage" missing', 'Home: 1 pane missing']);
  });

  it('sees the order on a phone, and does not mistake a new pane for one', () => {
    const order = (d: DashboardState, ids: string[]) =>
      (d.tabs[0].items = withOrder(d.tabs[0].items, 'xs', ids));
    expect(since((d) => order(d, ['c', 'a', 'b']))).toEqual(['Home: other order on a phone']);
    expect(
      since((d) => {
        d.tabs[0].items.push(tile('n', 9));
        order(d, ['a', 'n', 'b', 'c']);
      }),
    ).toEqual(['Home: 1 pane added']);
  });

  it('never leaves a side without a word', () => {
    expect(since((d) => Object.assign(d.tabs[0], { color: 'green' }))).toEqual(['Other changes']);
  });

  // A section of three panes and one under it.
  const header = (id: string, y: number): LayoutItem => ({
    ...tile(id),
    type: 'HeaderTile',
    y,
    w: 12,
    h: 2,
    props: { text: id },
  });
  const sections = (): DashboardState => ({
    ...base(),
    tabs: [
      {
        ...base().tabs[0],
        items: [
          header('Kitchen', 0),
          ...['k1', 'k2', 'k3'].map((id, i) => ({ ...tile(id, i * 3), y: 2 })),
          header('Hall', 6),
          { ...tile('h1'), y: 8 },
        ],
      },
      base().tabs[1],
    ],
  });
  const sent = (): DashboardState => {
    const doc = sections();
    const [home, garage] = doc.tabs;
    garage.items = [...garage.items, ...home.items.slice(0, 4).map((it) => ({ ...it, y: it.y + 4 }))];
    home.items = home.items.slice(4).map((it) => ({ ...it, y: it.y - 6 }));
    return doc;
  };

  it('says of a section that it went to another tab, and not that it is gone', () => {
    expect(differences(sections(), sent(), 'since')).toEqual(['Kitchen and its 3 panes moved to Garage']);
    expect(differences(sections(), sent(), 'against')).toEqual([
      'Kitchen and its 3 panes on Garage instead of Home',
    ]);
  });

  it('counts what was in the hand, and neither titles nor what made room', () => {
    const [home] = sections().tabs;
    const with_ = (items: LayoutItem[]): DashboardState => ({
      ...sections(),
      tabs: [{ ...home, items }, sections().tabs[1]],
    });
    const without = home.items.slice(4).map((it) => ({ ...it, y: it.y - 6 }));
    expect(differences(sections(), with_(without), 'since')).toEqual(['Home: 3 panes removed']);
    const moved = moveSection(home.items, 'Hall', 'Kitchen', 12);
    expect(differences(sections(), with_(moved), 'since')).toEqual(['Home: 1 pane moved']);
    const renamed = home.items.map((it) => (it.id === 'Hall' ? { ...it, props: { text: 'Landing' } } : it));
    expect(differences(sections(), with_(renamed), 'since')).toEqual(['Home: 1 title changed']);
  });

  it('knows the empty Home of another browser', () => {
    const blank = (id: string, items: LayoutItem[] = []): DashboardState => ({
      ...base(),
      tabs: [{ id, name: 'Home', items, alarmEntities: [] }],
    });
    expect(differences(blank('mine'), blank('theirs', [tile('x')]), 'since')).toEqual(['Home: 1 pane added']);
    // Somebody's own Home with something on it is another tab.
    const other = blank('theirs', [tile('x')]);
    expect(differences(blank('mine', [tile('y')]), other, 'since')).toHaveLength(2);
  });

  it('says how much there is where the words are the same on both sides', () => {
    const built = (rooms: number): DashboardState => ({
      ...base(),
      tabs: Array.from({ length: 6 }, (_, i) => ({
        id: `${rooms}-${i}`,
        name: `Floor ${i}`,
        items: Array.from({ length: rooms }, (_, k) => tile(`${rooms}-${i}-${k}`)),
      })),
    });
    const start = { ...base(), tabs: [{ id: 'h', name: 'Home', items: [] }] };
    const { mine, theirs } = bothSides(start, built(2), built(3));
    expect(mine.slice(0, -1)).toEqual(theirs.slice(0, -1));
    expect(mine.at(-1)).toBe('6 tabs with 12 panes in all');
    expect(theirs.at(-1)).toBe('6 tabs with 18 panes in all');
    // Not where the words already tell them apart.
    const one = changed((d) => (d.tabs[0].name = 'Ours'));
    const two = changed((d) => d.tabs[0].items.pop());
    expect(bothSides(base(), one, two)).toEqual({
      mine: ['Tab "Ours" instead of "Home"'],
      theirs: ['Home: 1 pane removed'],
    });
  });

  it('has a line for a version that is what both started from', () => {
    const mine = changed((d) => (d.tabs[0].name = 'Ours'));
    expect(bothSides(base(), mine, base()).theirs).toEqual(['As it was before your changes']);
  });

  it('stops at a few lines and says how many there are', () => {
    expect(shortList(['1', '2', '3', '4'])).toHaveLength(4);
    expect(shortList(['1', '2', '3', '4', '5'])).toEqual(['1', '2', '3', 'and 2 more differences']);
  });
});
