import { expect, it } from 'vitest';
import { HassStore } from '../hass/HassStore';
import { scanStarterEntities } from './starterFromLive';

it('Build from HA leaves out what has never reported', () => {
  const store = new HassStore();
  const states = {
    'sensor.backup_last_successful': 'unknown',
    'sensor.backup_next_scheduled': 'unavailable',
    'sensor.outside': '15.6',
    'person.somebody': 'unknown',
  };
  store.syncFromLive(
    Object.fromEntries(
      Object.entries(states).map(([entity_id, state]) => [
        entity_id,
        {
          entity_id,
          state,
          attributes: {},
          last_changed: '2026-12-24T12:00:00Z',
          last_updated: '2026-12-24T12:00:00Z',
          context: { id: 'c', user_id: null, parent_id: null },
        },
      ]),
    ),
  );
  expect(scanStarterEntities(store).map((s) => s.entityId)).toEqual(['sensor.outside']);
});
