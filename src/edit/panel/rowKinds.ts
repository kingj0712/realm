// The lists a pane can have: what one row of each is, which things belong in it, and what
// can be said about a row. Pure.
//
// Notes to self: a row of a list is saved in the shape its pane reads, so nothing here
// changes a saved dashboard. What a row has that no field shows stays in it untouched.
import { wattsPer } from '../../components/tiles/sankeyInput';
import type { House, Thing } from '../../house';
import { fillLook, lookById, thingsOfDevice, type Props } from '../looks';
import { deviceOf, isA, isCpu } from '../looks/about';
import { labelsFor } from '../looks/labels';
import type { PropDescriptor, PropsSchema, RowKind } from '../types';

export interface RowSpec {
  // What one of them is called: "Add a reading".
  one: string;
  // The prop of a row that says which entity it is about. 'self': the row is the id.
  // Null: it is about several.
  entity: string | null;
  // The prop with its name.
  name: string | null;
  fits: (thing: Thing, house: House) => boolean;
  make: (thing: Thing, label: string, house: House) => unknown;
  // What else can be said about a row.
  schema: PropsSchema;
}

const DECIMALS: PropDescriptor = { kind: 'number', label: 'Decimals', empty: 'Automatic', half: true };
const UNIT: PropDescriptor = { kind: 'string', label: 'Unit', empty: 'Automatic', half: true };
const LIMITS: PropDescriptor = { kind: 'limits', label: 'Limits' };
const COUNTS: PropDescriptor = {
  kind: 'select',
  label: 'It counts when it is',
  half: true,
  empty: 'On or open',
  options: [{ value: 'off', label: 'Off or closed' }],
};
const MEANS: PropDescriptor = {
  kind: 'select',
  label: 'Then it is',
  half: true,
  empty: 'Only brighter',
  options: [
    { value: 'warn', label: 'Worth a look' },
    { value: 'alarm', label: 'An alarm' },
  ],
};
const ICON: PropDescriptor = { kind: 'icon', label: 'Icon' };

const always = () => true;
const readings = lookById('readings')!.members!;
const states = lookById('status-list')!.members!;
const people = lookById('people')!.members!;
const table = lookById('table')!.members!;

const pair = (thing: Thing, label: string) => ({ entityId: thing.id, label });

// What a cell of a table shows of a thing: a switch when there is something to switch, a
// number, or else a mark.
export function cellOf(thing: Thing, house: House): Props {
  if (table.match(thing, house) > 0) return { type: 'toggle', entityId: thing.id };
  return { type: thing.numeric ? 'value' : 'binary', entityId: thing.id };
}

// A computer by its load, with what else its device has.
function hostOf(thing: Thing, label: string, house: House): Props {
  const {
    label: name = label,
    icon: _icon,
    ...props
  } = fillLook(lookById('server')!, thing, house)?.props ?? {
    cpuEntityId: thing.id,
  };
  const device = deviceOf(thing, house);
  const boot =
    device &&
    thingsOfDevice(device, house).find(
      (t) => t.deviceClass === 'timestamp' && /boot|up ?time/i.test(t.short),
    );
  return { name, ...props, ...(boot && { uptimeEntityId: boot.id }) };
}

const KINDS: Record<RowKind, RowSpec> = {
  readings: {
    one: 'a reading',
    entity: 'entityId',
    name: 'label',
    fits: (thing) => thing.numeric,
    make: readings.entry,
    schema: { precision: DECIMALS, unit: UNIT, thresholds: LIMITS },
  },
  states: {
    one: 'a door, a light, a sensor',
    entity: 'entityId',
    name: 'label',
    fits: (thing, house) => states.match(thing, house) > 0,
    make: states.entry,
    schema: {
      activeWhen: COUNTS,
      activeStatus: MEANS,
      stateLabels: { kind: 'words', label: 'What it says' },
    },
  },
  zones: {
    one: 'a zone',
    entity: 'entityId',
    name: 'label',
    fits: (thing) => isA(thing, 'switch', 'valve', 'input_boolean'),
    make: pair,
    schema: {},
  },
  people: {
    one: 'somebody',
    entity: 'self',
    name: null,
    fits: (thing, house) => people.match(thing, house) > 0,
    make: (thing) => thing.id,
    schema: {},
  },
  watched: {
    one: 'something to watch',
    entity: 'self',
    name: null,
    fits: (thing) => !thing.numeric,
    make: (thing) => thing.id,
    schema: {},
  },
  table: {
    one: 'a row',
    entity: null,
    name: 'label',
    fits: always,
    make: (thing, label, house) => ({ label, cells: [cellOf(thing, house)] }),
    schema: { cells: { kind: 'rows', label: 'In this row', rowKind: 'cells' } },
  },
  cells: {
    one: 'something to this row',
    entity: 'entityId',
    name: null,
    fits: always,
    make: (thing, _, house) => cellOf(thing, house),
    schema: {
      type: {
        kind: 'select',
        label: 'Shown as',
        options: [
          { value: 'value', label: 'A number' },
          { value: 'binary', label: 'A mark' },
          { value: 'toggle', label: 'A switch' },
        ],
      },
      icon: ICON,
      precision: DECIMALS,
      unit: UNIT,
      activeWhen: COUNTS,
      activeStatus: MEANS,
      thresholds: LIMITS,
    },
  },
  extras: {
    one: 'something',
    entity: 'entityId',
    name: 'label',
    fits: always,
    make: pair,
    schema: {},
  },
  flows: {
    one: 'a meter',
    entity: 'entityId',
    name: 'label',
    fits: (thing) => thing.numeric && wattsPer(thing.unit ?? '') !== null,
    make: pair,
    schema: {
      role: {
        kind: 'select',
        label: 'Drawn as',
        empty: 'By its name',
        options: [
          { value: 'solar', label: 'Solar' },
          { value: 'grid', label: 'Grid' },
          { value: 'battery', label: 'Battery' },
          { value: 'other', label: 'Something else' },
        ],
      },
    },
  },
  hosts: {
    one: 'a computer',
    entity: 'cpuEntityId',
    name: 'name',
    fits: isCpu,
    make: hostOf,
    schema: {
      memoryEntityId: { kind: 'entity', label: 'Memory' },
      diskEntityId: { kind: 'entity', label: 'Disk' },
      uptimeEntityId: { kind: 'entity', label: 'Running since' },
      statusEntityId: { kind: 'entity', label: 'Is it on' },
    },
  },
};

export const rowKindOf = (kind: RowKind | undefined): RowSpec => KINDS[kind ?? 'watched'];

const cellSchema = KINDS.cells.schema;
const OF_TYPE: Record<string, string[]> = {
  value: ['type', 'precision', 'unit', 'thresholds'],
  binary: ['type', 'icon', 'activeWhen', 'activeStatus'],
  toggle: ['type', 'icon'],
};

// The fields of one row. Those of a cell hang on what it is shown as.
export function schemaOf(kind: RowKind | undefined, row: unknown): PropsSchema {
  if (kind !== 'cells') return rowKindOf(kind).schema;
  const type = String((row as Props).type ?? 'value');
  return Object.fromEntries((OF_TYPE[type] ?? ['type']).map((prop) => [prop, cellSchema[prop]]));
}

const recordOf = (row: unknown): Props => (row && typeof row === 'object' ? (row as Props) : {});
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

export const entityOfRow = (spec: RowSpec, row: unknown): string | undefined =>
  spec.entity === 'self' ? text(row) : spec.entity ? text(recordOf(row)[spec.entity]) : undefined;
export const nameOfRow = (spec: RowSpec, row: unknown): string | undefined =>
  spec.name ? text(recordOf(row)[spec.name]) : undefined;

// The row with one thing changed. An empty field is left out, not saved as nothing.
export function withField(row: unknown, prop: string, value: unknown): Props {
  const { [prop]: _before, ...rest } = recordOf(row);
  return value === undefined || value === '' ? rest : { ...rest, [prop]: value };
}

export const withEntity = (spec: RowSpec, row: unknown, id: string): unknown =>
  spec.entity === 'self' ? id : spec.entity ? { ...recordOf(row), [spec.entity]: id } : row;

// One more, named so that it can be told from the ones that are there.
export function withRow(spec: RowSpec, rows: readonly unknown[], thing: Thing, house: House): unknown[] {
  const others = rows.flatMap((row) => house.things.get(entityOfRow(spec, row) ?? '') ?? []);
  const [label] = labelsFor([thing, ...others]);
  return [...rows, spec.make(thing, label, house)];
}

export function withMoved<T>(rows: readonly T[], from: number, to: number): T[] {
  const next = [...rows];
  const [row] = next.splice(from, 1);
  next.splice(Math.min(Math.max(0, to), next.length), 0, row);
  return next;
}
