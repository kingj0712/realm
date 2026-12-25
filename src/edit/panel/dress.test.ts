import { describe, expect, it } from 'vitest';
import { smallHouse } from '../../house/fixtures';
import type { LayoutItem } from '../types';
import { dressFor, withLook } from './dress';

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
