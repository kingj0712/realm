import { describe, expect, it } from 'vitest';
import { LAYOUT_VERSION, type DashboardState } from '../state/model';
import { differences, shortList } from './compareDashboards';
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

  it('counts tiles per tab, each once', () => {
    const lines = since((d) => {
      d.tabs[0].items = [
        tile('a', 9),
        { ...tile('b', 9), props: { label: 'Door' } },
        tile('new'),
        tile('n2'),
      ];
      d.tabs[1].items[0].h = 8;
    });
    expect(lines).toEqual(['Home: 2 tiles added, 1 removed, 1 moved, 1 changed', 'Garage: 1 tile moved']);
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
    expect(lines).toEqual(['Tab "Barn" only here', 'Tab "Garage" missing', 'Home: 1 tile missing']);
  });

  it('stops at a few lines and says how many there are', () => {
    expect(shortList(['1', '2', '3', '4'])).toHaveLength(4);
    expect(shortList(['1', '2', '3', '4', '5'])).toEqual(['1', '2', '3', 'and 2 more differences']);
  });
});
