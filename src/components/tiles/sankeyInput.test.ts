import { describe, expect, it } from 'vitest';
import { readSankey, type SankeyNodeSpec } from './sankeyInput';
import { layoutSankey, UNMETERED_LABEL } from './sankeyLayout';

const BOX = { top: 10, height: 140, gap: 2 };

// An entity as the store hands it over: the state is always a string.
const ent = (state: string, unit?: string) => ({
  state,
  attributes: unit ? { unit_of_measurement: unit } : {},
});

const node = (label: string): SankeyNodeSpec => ({ entityId: `sensor.${label.toLowerCase()}`, label });
const GRID = node('GRID');
const SOLAR = node('SOLAR');
const BATTERY = node('BATTERY');
const HOME = node('HOME');
const CIRCUITS = node('CIRCUITS');

const brief = (side: Array<{ label: string; value: number }>) => side.map((n) => [n.label, n.value]);

describe('readSankey', () => {
  it('reads positive readings onto the side they are listed on', () => {
    const input = readSankey([GRID, SOLAR], [HOME], [ent('1.8', 'kW'), ent('3.2', 'kW'), ent('5.0', 'kW')]);
    expect(brief(input.sources)).toEqual([
      ['GRID', 1.8],
      ['SOLAR', 3.2],
    ]);
    expect(brief(input.consumers)).toEqual([['HOME', 5]]);
    expect(input.unit).toBe('kW');
    expect(input.sources[0]).toEqual({ entityId: 'sensor.grid', label: 'GRID', value: 1.8, unit: 'kW' });
  });

  it('moves an exporting grid meter to the consumer side', () => {
    // The reported case: grid -2.0 kW, solar 5.0, home 3.0. Math.abs() drew
    // GRID 2.0 as a source and an Unmetered load of 4.0.
    const input = readSankey([GRID, SOLAR], [HOME], [ent('-2.0', 'kW'), ent('5.0', 'kW'), ent('3.0', 'kW')]);
    expect(brief(input.sources)).toEqual([['SOLAR', 5]]);
    expect(brief(input.consumers)).toEqual([
      ['HOME', 3],
      ['GRID', 2],
    ]);

    // Through the layout: 5.0 in, 5.0 out, nothing left to call Unmetered.
    const layout = layoutSankey(input.sources, input.consumers, BOX);
    expect(layout.total).toBe(5);
    expect([...layout.sources, ...layout.consumers].some((n) => n.unmetered)).toBe(false);
  });

  it('moves a charging battery listed as a source to the consumer side', () => {
    // The demo defaults: 1.8 + 3.2 in, 4.5 to the home and 0.5 into the battery.
    const input = readSankey(
      [GRID, SOLAR, BATTERY],
      [HOME],
      [ent('1.8', 'kW'), ent('3.2', 'kW'), ent('-0.5', 'kW'), ent('4.5', 'kW')],
    );
    expect(brief(input.sources)).toEqual([
      ['GRID', 1.8],
      ['SOLAR', 3.2],
    ]);
    expect(brief(input.consumers)).toEqual([
      ['HOME', 4.5],
      ['BATTERY', 0.5],
    ]);
    const layout = layoutSankey(input.sources, input.consumers, BOX);
    expect(layout.sources.map((n) => n.label)).not.toContain(UNMETERED_LABEL);
    expect(layout.consumers.map((n) => n.label)).not.toContain(UNMETERED_LABEL);
  });

  it('moves a negative consumer to the source side', () => {
    // A battery listed as a load (positive is charging) that is discharging.
    const input = readSankey(
      [GRID],
      [HOME, BATTERY],
      [ent('1.0', 'kW'), ent('3.0', 'kW'), ent('-2.0', 'kW')],
    );
    expect(brief(input.sources)).toEqual([
      ['GRID', 1],
      ['BATTERY', 2],
    ]);
    expect(brief(input.consumers)).toEqual([['HOME', 3]]);
  });

  it('never hands the layout a negative value', () => {
    const input = readSankey([GRID, SOLAR], [HOME, BATTERY], [ent('-1'), ent('-2'), ent('-3'), ent('-4')]);
    for (const n of [...input.sources, ...input.consumers]) expect(n.value).toBeGreaterThanOrEqual(0);
    // Every node crossed over, each side still in its listed order.
    expect(brief(input.sources)).toEqual([
      ['HOME', 3],
      ['BATTERY', 4],
    ]);
    expect(brief(input.consumers)).toEqual([
      ['GRID', 1],
      ['SOLAR', 2],
    ]);
  });

  it('keeps the ones that do not answer apart, and does not read them as zero', () => {
    const input = readSankey(
      [GRID, SOLAR, BATTERY],
      [HOME],
      [null, ent('unavailable', 'kW'), undefined, ent('2.0', 'kW')],
    );
    expect(input.sources).toEqual([]);
    expect(input.silent.map((n) => [n.label, n.asSource])).toEqual([
      ['GRID', true],
      ['SOLAR', true],
      ['BATTERY', true],
    ]);
    expect(brief(input.consumers)).toEqual([['HOME', 2]]);
    expect(input.unit).toBe('kW');
  });

  it('converts W, kW and MW to the first unit listed', () => {
    // The reported case: "SOLAR 3200.0 kW", "CIRCUITS 500.0 kW".
    const input = readSankey(
      [GRID, SOLAR],
      [HOME, CIRCUITS],
      [ent('1.8', 'kW'), ent('3200', 'W'), ent('4.5', 'kW'), ent('500', 'W')],
    );
    expect(input.unit).toBe('kW');
    expect(brief(input.sources)).toEqual([
      ['GRID', 1.8],
      ['SOLAR', 3.2],
    ]);
    expect(brief(input.consumers)).toEqual([
      ['HOME', 4.5],
      ['CIRCUITS', 0.5],
    ]);
    for (const n of [...input.sources, ...input.consumers]) expect(n.unit).toBe('kW');
    // 5.0 against 5.0 once they are in one unit.
    expect(layoutSankey(input.sources, input.consumers, BOX).total).toBeCloseTo(5);
  });

  it('lets the node order choose the unit', () => {
    const input = readSankey([SOLAR, GRID], [HOME], [ent('3200', 'W'), ent('1.8', 'kW'), ent('0.005', 'MW')]);
    expect(input.unit).toBe('W');
    expect(brief(input.sources)).toEqual([
      ['SOLAR', 3200],
      ['GRID', 1800],
    ]);
    expect(input.consumers[0].value).toBeCloseTo(5000);
  });

  it('tells mW from MW, because units are case-sensitive', () => {
    // mW is not in the table, so this is the "cannot convert" case and not a
    // silent factor of a billion.
    const input = readSankey([GRID], [HOME], [ent('5', 'mW'), ent('5', 'MW')]);
    expect(input.unit).toBe('');
    expect(input.sources[0]).toMatchObject({ value: 5, unit: 'mW' });
    expect(input.consumers[0]).toMatchObject({ value: 5, unit: 'MW' });
  });

  it('keeps each node its own unit when they cannot be converted', () => {
    const input = readSankey([GRID, SOLAR], [HOME], [ent('1.8', 'kW'), ent('12', 'A'), ent('4.5', 'kW')]);
    // No shared unit: the totals and the Unmetered node print none.
    expect(input.unit).toBe('');
    expect(input.sources.map((n) => [n.value, n.unit])).toEqual([
      [1.8, 'kW'],
      [12, 'A'],
    ]);
    expect(input.consumers[0].unit).toBe('kW');
  });

  it('treats a node with no unit as being in the shared one', () => {
    const input = readSankey([GRID, SOLAR], [HOME], [ent('1.8', 'kW'), ent('3.2'), ent('5000', 'W')]);
    expect(input.unit).toBe('kW');
    expect(input.sources.map((n) => [n.value, n.unit])).toEqual([
      [1.8, 'kW'],
      [3.2, 'kW'],
    ]);
    expect(input.consumers[0]).toMatchObject({ value: 5, unit: 'kW' });
  });

  it('passes any single unit through untouched, known or not', () => {
    const input = readSankey([GRID], [HOME], [ent('12', 'gal/min'), ent('9', 'gal/min')]);
    expect(input.unit).toBe('gal/min');
    expect(input.sources[0]).toMatchObject({ value: 12, unit: 'gal/min' });
  });

  it('has no unit when no entity reports one', () => {
    const input = readSankey([GRID], [HOME], [ent('2'), ent('2')]);
    expect(input.unit).toBe('');
    expect(input.sources[0].unit).toBe('');
  });

  it('ignores a unit that is not a string', () => {
    const input = readSankey(
      [GRID],
      [HOME],
      [{ state: '2', attributes: { unit_of_measurement: 5 } }, ent('2')],
    );
    expect(input.sources[0].unit).toBe('');
  });

  it('handles empty lists', () => {
    expect(readSankey([], [], [])).toEqual({ sources: [], consumers: [], silent: [], unit: '' });
  });
});
