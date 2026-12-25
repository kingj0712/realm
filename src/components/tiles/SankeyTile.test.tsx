import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { HassProvider, HassStore } from '../../hass';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { SankeyTile } from './SankeyTile';

// Notes to self: sankeyInput.test.ts and sankeyLayout.test.ts cover the math.
// This file checks the pane is actually wired to them, from an entity's state
// string to the text drawn. The negative-reading bug lived in exactly that
// gap: the layout test passed while the pane still ran Math.abs() first.
afterEach(cleanup);

const power = (id: string, state: string, unit = 'kW'): HassEntity => ({
  entity_id: id,
  state,
  attributes: { unit_of_measurement: unit },
  last_changed: '2026-06-10T12:00:00.000Z',
  last_updated: '2026-06-10T12:00:00.000Z',
  context: { id: id, user_id: null, parent_id: null },
});

const GRID = { entityId: 'sensor.grid', label: 'GRID' };
const SOLAR = { entityId: 'sensor.solar', label: 'SOLAR' };
const HOME = { entityId: 'sensor.home', label: 'HOME' };
const CIRCUITS = { entityId: 'sensor.circuits', label: 'CIRCUITS' };

// Renders the pane over the given entities and reads back what it drew, one
// [label, value] pair per node, per column.
function draw(entities: HassEntity[], sources: (typeof GRID)[], consumers: (typeof GRID)[]) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  const { container } = render(
    <HassProvider store={store}>
      {/* Half a screen wide: ribbons need the room. */}
      <Pane initial={{ w: 680, h: 216 }}>
        <SankeyTile sources={sources} consumers={consumers} />
      </Pane>
    </HassProvider>,
  );
  const column = (consumerSide: boolean) =>
    [...container.querySelectorAll('svg g:has(.sankey-tile__label)')]
      .filter((g) => (g.querySelector('.sankey-tile__node--con') !== null) === consumerSide)
      .map((g) => [
        g.querySelector('.sankey-tile__label')?.textContent,
        g.querySelector('.sankey-tile__value')?.textContent,
      ]);
  return {
    sources: column(false),
    consumers: column(true),
    ribbons: container.querySelectorAll('.sankey-tile__ribbon').length,
  };
}

describe('SankeyTile', () => {
  it('names the meter that does not answer, and does not say all from solar', () => {
    const entities = [
      power('sensor.grid', 'unavailable'),
      power('sensor.solar', '0.6'),
      power('sensor.home', '3.4'),
    ];
    const line = (w: number, h: number, grid = entities[0]) => {
      const store = new HassStore(
        Object.fromEntries([grid, ...entities.slice(1)].map((e) => [e.entity_id, e])),
      );
      const { container } = render(
        <HassProvider store={store}>
          <Pane initial={{ w, h }}>
            <SankeyTile sources={[GRID, SOLAR]} consumers={[HOME]} />
          </Pane>
        </HassProvider>,
      );
      const text = (container.querySelector('.context-line') ?? container.querySelector('.tile__meta'))!;
      const bar = container.querySelector('.mix-bar') != null;
      cleanup();
      return [text.textContent, bar];
    };
    expect(line(336, 104)).toEqual(['Grid offline', false]);
    expect(line(680, 216)).toEqual(['3.4 kW in all, grid offline', false]);
    // With everybody there and the grid covering the rest, the mix is known.
    expect(line(336, 104, power('sensor.grid', '2.8'))).toEqual(['82% grid, 18% solar', true]);
  });

  it('draws an exporting grid meter as a consumer, with no Unmetered node', () => {
    // Used to be: GRID 2.0 kW as a source and "Unmetered 4.0 kW" as a load.
    const drawn = draw(
      [power('sensor.grid', '-2.0'), power('sensor.solar', '5.0'), power('sensor.home', '3.0')],
      [GRID, SOLAR],
      [HOME],
    );
    expect(drawn.sources).toEqual([['SOLAR', '5.0 kW']]);
    expect(drawn.consumers).toEqual([
      ['HOME', '3.0 kW'],
      ['GRID', '2.0 kW'],
    ]);
    expect(drawn.ribbons).toBe(2);
  });

  it('prints mixed W and kW readings in one unit', () => {
    // Used to be: "SOLAR 3200.0 kW", "CIRCUITS 500.0 kW", "Unmetered 2697.3 kW".
    const drawn = draw(
      [
        power('sensor.grid', '1.8'),
        power('sensor.solar', '3200', 'W'),
        power('sensor.home', '4.5'),
        power('sensor.circuits', '500', 'W'),
      ],
      [GRID, SOLAR],
      [HOME, CIRCUITS],
    );
    expect(drawn.sources).toEqual([
      ['GRID', '1.8 kW'],
      ['SOLAR', '3.2 kW'],
    ]);
    expect(drawn.consumers).toEqual([
      ['HOME', '4.5 kW'],
      ['CIRCUITS', '0.5 kW'],
    ]);
  });

  it('gives the Unmetered node the shared unit', () => {
    const drawn = draw(
      [power('sensor.grid', '1.8'), power('sensor.solar', '3.2'), power('sensor.circuits', '2.4')],
      [GRID, SOLAR],
      [CIRCUITS],
    );
    expect(drawn.consumers).toEqual([
      ['CIRCUITS', '2.4 kW'],
      ['Unmetered', '2.6 kW'],
    ]);
  });

  it('leaves the unit off the Unmetered node when the nodes do not share one', () => {
    const drawn = draw([power('sensor.grid', '5', 'kW'), power('sensor.home', '3', 'A')], [GRID], [HOME]);
    expect(drawn.sources).toEqual([['GRID', '5.0 kW']]);
    expect(drawn.consumers).toEqual([
      ['HOME', '3.0 A'],
      ['Unmetered', '2.0'],
    ]);
  });

  it('says so when nothing is flowing', () => {
    const store = new HassStore({
      'sensor.grid': power('sensor.grid', '0'),
      'sensor.home': power('sensor.home', '0.0'),
    });
    const { container } = render(
      <HassProvider store={store}>
        <SankeyTile sources={[GRID]} consumers={[HOME]} />
      </HassProvider>,
    );
    expect(container.querySelector('.context-line')?.textContent).toBe('No power flowing');
    expect(container.querySelector('.hero__num')?.textContent).toBe('0.0');
  });

  it('does not call a house without readings a house that uses nothing', () => {
    const { container } = render(
      <HassProvider store={new HassStore({})}>
        <SankeyTile sources={[GRID]} consumers={[HOME]} />
      </HassProvider>,
    );
    expect(container.textContent).not.toContain('No power flowing');
    expect(container.textContent).not.toContain('0.0');
    expect(container.querySelector('.missing-state')).not.toBeNull();
  });
});
