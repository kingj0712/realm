import { describe, expect, it } from 'vitest';
import { sampleHouse } from '../../house';
import { smallHouse } from '../../house/fixtures';
import { classOf } from '../canvas/sizes';
import type { LayoutItem } from '../types';
import { dressFor, withLook } from './dress';
import showcase from './fixtures/showcase-0.14.6.json';
import { keptOf, lookChoices, switched } from './lookChoices';

const house = smallHouse({
  Basement: {
    'Sump pump': [
      'binary_sensor | High water | off | moisture',
      'sensor | Pit level | 8 | distance in m',
      'camera | Pit | idle',
    ],
  },
});
const thing = (name: string) => [...house.things.values()].find((t) => t.short === name)!;
const PIT = 'sensor.sump_pump_pit_level';
const pump: LayoutItem = {
  id: 'pump',
  type: 'AlarmTile',
  x: 0,
  y: 0,
  w: 3,
  h: 4,
  props: { entityId: 'binary_sensor.sump_pump_high_water', label: 'Sump pump', activeText: 'High water' },
};
const beside: LayoutItem = { ...pump, id: 'beside', x: 3, type: 'ValueTile', props: {} };

describe('a pane that is given something its look cannot show', () => {
  it('becomes what shows it, with nothing left of the alarm', () => {
    const dress = dressFor(pump, thing('Pit level'), house)!;
    expect(dress).toMatchObject({ type: 'ValueTile', w: 3, h: 4 });
    expect(dress.props).toEqual({ entityId: 'sensor.sump_pump_pit_level', icon: 'mdiRuler' });
  });

  it('gets the size its new look is made for when there is room, and else keeps its own', () => {
    const dress = dressFor(pump, thing('Pit'), house)!;
    expect(dress.type).toBe('CameraTile');
    expect(withLook([pump, beside], pump, dress)[0]).toMatchObject({ id: 'pump', w: 3, h: 8 });
    const under = { ...beside, id: 'under', x: 0, y: 4 };
    expect(withLook([pump, beside, under], pump, dress)[0]).toMatchObject({ x: 0, y: 0, w: 3, h: 4 });
  });
});

// Every pane in every look it can have, on a page from before the size classes: its panes
// are 7, 9 and 11 rows high. And back again.
describe('another look on an old page', () => {
  const sample = sampleHouse();
  const page = showcase as LayoutItem[];
  const rects = (items: readonly LayoutItem[]) => items.map(({ id, x, y, w, h }) => [id, x, y, w, h]);
  const only = (items: readonly LayoutItem[], id: string) => items.filter((it) => it.id !== id);
  const switches = page.flatMap((item) =>
    lookChoices(item, sample).flatMap(({ look, to }) => (to ? [{ item, look, to }] : [])),
  );

  it('moves nobody else', () => {
    expect(switches.length).toBeGreaterThan(80);
    for (const { item, look, to } of switches) {
      const next = withLook(page, item, to);
      expect(rects(only(next, item.id)), `${item.type} as ${look.type}`).toEqual(rects(only(page, item.id)));
      const { w, h } = next.find((it) => it.id === item.id)!;
      if (classOf(item) === null) expect([w, h]).toEqual([item.w, item.h]);
    }
  });

  it('and is always one press from the look it had', () => {
    for (const { item, look, to } of switches) {
      const there = switched(page, item, to);
      const now = there.find((it) => it.id === item.id)!;
      const back = lookChoices(now, sample, keptOf(item.id)).find((c) => c.look.type === item.type);
      expect(back?.to?.props, `${item.type} as ${look.type}`).toEqual(item.props);
      expect(switched(there, now, back!.to!)).toEqual(page);
    }
  });

  it('gives the rows below back as they were, and nothing that somebody moved since', () => {
    const alone: LayoutItem = { ...pump, type: 'ValueTile', props: { entityId: PIT } };
    // Two empty rows, and then a header.
    const header: LayoutItem = { ...alone, id: 'header', type: 'HeaderTile', y: 6, h: 2, props: {} };
    const items = [alone, header];
    const chart = lookChoices(alone, house).find((c) => c.to && c.look.name === 'Chart')!.to!;
    const there = switched(items, alone, chart);
    expect(there[1].y).toBeGreaterThan(6);
    const goBack = (now: LayoutItem[]) =>
      switched(
        now,
        now[0],
        lookChoices(now[0], house, keptOf('pump')).find((c) => c.look.type === 'ValueTile')!.to!,
      );
    expect(goBack(there)).toEqual(items);

    const again = switched(items, alone, chart);
    const further = again.map((it) => (it.id === 'header' ? { ...it, y: 30 } : it));
    expect(goBack(further)[1].y).not.toBe(6);
  });
});
