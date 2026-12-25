import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { HassProvider, HassStore } from '../../hass';
import type { HassEntity } from '../../types';
import { HeatmapTile } from './HeatmapTile';

afterEach(cleanup);

const energy = (history: unknown): HassEntity => ({
  entity_id: 'sensor.daily_energy',
  state: '38.2',
  attributes: { friendly_name: 'Daily Energy', unit_of_measurement: 'kWh', history_28d: history },
  last_changed: '2026-06-10T12:00:00.000Z',
  last_updated: '2026-06-10T12:00:00.000Z',
  context: { id: 'test', user_id: null, parent_id: null },
});

function draw(history: unknown) {
  const store = new HassStore({ 'sensor.daily_energy': energy(history) });
  return render(
    <HassProvider store={store}>
      <HeatmapTile entityId="sensor.daily_energy" />
    </HassProvider>,
  ).container;
}

describe('HeatmapTile', () => {
  it('says there is no data when the history attribute is not an array', () => {
    // Each of these used to throw "series is not iterable" while rendering.
    // On the Components page, which has no error boundary, that unmounted
    // everything.
    for (const history of [5, 'abc', { a: 1 }, null, undefined, true]) {
      const container = draw(history);
      expect(container.textContent, String(history)).toContain('No data');
      expect(container.querySelectorAll('.heatmap-tile__cell')).toHaveLength(0);
      cleanup();
    }
  });

  it('draws one cell per day, leaves gaps empty and prints the range', () => {
    const container = draw([22, null, 45, 'x', 30]);
    expect(container.querySelectorAll('.heatmap-tile__cell')).toHaveLength(5);
    expect(container.querySelectorAll('.heatmap-tile__cell--empty')).toHaveLength(2);
    const legend = [...container.querySelectorAll('.heatmap-tile__legend-value')].map((n) => n.textContent);
    expect(legend).toEqual(['22', '45 kWh']);
  });
});
