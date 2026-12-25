import { describe, expect, it } from 'vitest';
import { HassStore } from '../hass/HassStore';
import type { HassEntity } from '../types';
import { hasOverlaps } from '../layout/grid';
import { buildStarterLayout, scanStarterEntities } from './starterFromLive';

const live = (id: string, state = 'on'): [string, HassEntity] => [
  id,
  {
    entity_id: id,
    state,
    attributes: {},
    last_changed: '2026-12-24T12:00:00Z',
    last_updated: '2026-12-24T12:00:00Z',
    context: { id: 'ctx', user_id: null, parent_id: null },
  },
];

describe('build from HA', () => {
  const store = new HassStore();
  store.syncFromLive(
    Object.fromEntries([
      live('weather.home', 'sunny'),
      live('climate.living', 'heat'),
      live('climate.bedroom', 'heat'),
      live('light.kitchen'),
      live('light.porch'),
      live('camera.drive', 'idle'),
      live('cover.garage', 'closed'),
      live('sensor.outside', '54'),
    ]),
  );
  const layout = buildStarterLayout(scanStarterEntities(store), store);

  it('leaves the decimals to Home Assistant', () => {
    expect(layout.find((i) => i.type === 'ValueTile')?.props).toEqual({ entityId: 'sensor.outside' });
  });

  it('stacks the small panes beside the big ones instead of leaving holes', () => {
    expect(hasOverlaps(layout)).toBe(false);
    expect(layout.map((i) => `${i.type} ${i.x},${i.y} ${i.w}x${i.h}`)).toEqual([
      'WeatherTile 0,0 6x8',
      'SetpointTile 6,0 3x4',
      'SetpointTile 9,0 3x4',
      'ToggleTile 6,4 3x4',
      'ToggleTile 9,4 3x4',
      'ButtonTile 0,8 3x4',
      'CameraTile 3,8 3x8',
      'ValueTile 6,8 3x4',
    ]);
  });

  it('lets a button say what it does by itself', () => {
    expect(layout.find((i) => i.type === 'ButtonTile')?.props).toEqual({ entityId: 'cover.garage' });
  });
});
