import { expect, it } from 'vitest';
import { sampleHouse } from '../../house';
import { TILE_REGISTRY } from '../tileRegistry';
import {
  cellOf,
  entityOfRow,
  nameOfRow,
  rowKindOf,
  schemaOf,
  withEntity,
  withField,
  withMoved,
  withRow,
} from './rowKinds';

const house = sampleHouse();
const thing = (id: string) => house.things.get(id)!;

it('reads every row of every list a new pane comes with', () => {
  for (const { type, schema, defaultProps } of TILE_REGISTRY) {
    for (const [prop, { kind, rowKind }] of Object.entries(schema)) {
      if (kind !== 'rows') continue;
      const spec = rowKindOf(rowKind);
      for (const row of (defaultProps[prop] ?? []) as unknown[]) {
        if (spec.entity) expect(entityOfRow(spec, row), `${type} ${prop}`).toMatch(/\./);
        if (spec.name) expect(nameOfRow(spec, row), `${type} ${prop}`).toBeTruthy();
        // And what stands in it is something that could have been chosen here.
        const own = house.things.get(entityOfRow(spec, row) ?? '');
        if (own) expect(spec.fits(own, house), `${type} ${own.id}`).toBe(true);
        // Nothing in a row that nobody can see.
        const fields = [spec.entity, spec.name, ...Object.keys(schemaOf(rowKind, row))];
        if (typeof row === 'object') expect(fields).toEqual(expect.arrayContaining(Object.keys(row!)));
      }
    }
  }
});

it('adds a row under a name that tells it from the others', () => {
  const spec = rowKindOf('readings');
  const one = withRow(spec, [], thing('sensor.boiler_supply_temp'), house);
  const two = withRow(spec, one, thing('sensor.boiler_return_temp'), house);
  expect(two.map((row) => nameOfRow(spec, row))).toEqual(['Supply temperature', 'Return']);
  expect(withRow(rowKindOf('people'), [], thing('person.user_1'), house)).toEqual(['person.user_1']);
});

it('adds a computer with everything its device has', () => {
  const [host] = withRow(rowKindOf('hosts'), [], thing('sensor.nas_cpu'), house);
  expect(host).toMatchObject({
    name: 'NAS',
    cpuEntityId: 'sensor.nas_cpu',
    memoryEntityId: 'sensor.nas_memory',
    uptimeEntityId: 'sensor.nas_uptime',
  });
  expect(host).not.toHaveProperty('icon');
});

it('shows a thing in a table the way it is', () => {
  expect(cellOf(thing('light.basement_workshop'), house).type).toBe('toggle');
  expect(cellOf(thing('sensor.basement_humidity'), house).type).toBe('value');
  expect(cellOf(thing('binary_sensor.basement_motion'), house).type).toBe('binary');
  expect(Object.keys(schemaOf('cells', { type: 'toggle' }))).toEqual(['type', 'icon']);
});

it('changes one field and leaves the rest of the row alone', () => {
  const row = { entityId: 'a.b', label: 'A', somethingOld: 1 };
  expect(withField(row, 'label', '')).toEqual({ entityId: 'a.b', somethingOld: 1 });
  expect(withField(row, 'precision', 0)).toEqual({ ...row, precision: 0 });
  expect(withEntity(rowKindOf('readings'), row, 'c.d')).toEqual({ ...row, entityId: 'c.d' });
  expect(withEntity(rowKindOf('people'), 'person.a', 'person.b')).toBe('person.b');
});

it('moves a row', () => {
  expect(withMoved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  expect(withMoved(['a', 'b', 'c'], 2, -4)).toEqual(['c', 'a', 'b']);
});
