// Turns the entities behind a Sankey pane into the numbers the layout draws.
// Pure: no React, no DOM. sankeyLayout.ts only ever sees what comes out of here.
//
// Notes to self, the two rules this file exists to keep:
// 1. Sign is direction. A node is listed on the side where its positive
//    reading belongs. A negative reading means power is running the other way,
//    so the node moves to the other column with the same size: a grid meter at
//    -2.0 kW is exporting (a consumer), a battery at -0.5 kW is charging (a
//    consumer). EnergyFlowTile reads the same two sensors the same way. This
//    used to be Math.abs(), which drew an export as an import and then left
//    the layout to invent an Unmetered load for the difference.
// 2. One unit. W, kW and MW are converted to one unit before anything is
//    added up. Every value used to be printed with the first node's unit, so
//    3200 W next to 1.8 kW read "3200.0 kW" and the totals were nonsense.
import type { HassEntity } from '../../types';
import { parseNumber } from '../../format/value';
import type { PowerRole } from './powerRoles';
import { rowName } from './rowName';

export interface SankeyNodeSpec {
  entityId: string;
  // Left out, the name in Home Assistant.
  label?: string;
  // What kind of supply it is, which decides its color. Left out, the name says
  // (powerRoles.ts).
  role?: PowerRole;
}

export interface SankeyReading {
  entityId: string;
  label: string;
  role?: PowerRole;
  // Never negative. The sign has already been spent on choosing the column.
  value: number;
  // The unit to print after the value, '' for none. After a conversion this
  // is the shared unit, which is not always the one the entity reports.
  unit: string;
}

export interface SankeyInput {
  sources: SankeyReading[];
  consumers: SankeyReading[];
  // The ones without a reading: offline, or not there. They have no width to draw, and
  // the pane has to say so. A zero would be a source that gives nothing.
  silent: Array<SankeyReading & { asSource: boolean }>;
  // The unit every value is in, for totals and the Unmetered node. '' when the
  // nodes do not share one (see mixed units below), so nothing false is shown.
  unit: string;
}

// Watts per unit, for the power units Home Assistant reports. A Map and not an
// object so a unit named like an Object.prototype member cannot match.
const WATTS = new Map<string, number>([
  ['W', 1],
  ['kW', 1_000],
  ['MW', 1_000_000],
]);

// Watts in one of a power unit, or null for anything else.
export const wattsPer = (unit: string): number | null => WATTS.get(unit) ?? null;

// The part of an entity this file reads, so tests can pass plain objects.
type EntityLike = Pick<HassEntity, 'state' | 'attributes'>;

function read(node: SankeyNodeSpec, ent: EntityLike | null | undefined): SankeyReading {
  const v = parseNumber(ent?.state) ?? 0;
  const unit = ent?.attributes?.unit_of_measurement;
  return {
    entityId: node.entityId,
    label: rowName(node.label, ent, node.entityId),
    ...(node.role && { role: node.role }),
    value: v,
    unit: typeof unit === 'string' ? unit : '',
  };
}

// `entities` lines up with [...sources, ...consumers], which is the order
// SankeyTile passes to useEntities().
export function readSankey(
  sources: readonly SankeyNodeSpec[],
  consumers: readonly SankeyNodeSpec[],
  entities: ReadonlyArray<EntityLike | null | undefined>,
): SankeyInput {
  const all = [
    ...sources.map((node, i) => ({ ...read(node, entities[i]), asSource: true })),
    ...consumers.map((node, i) => ({ ...read(node, entities[sources.length + i]), asSource: false })),
  ];
  const answers = (_: unknown, i: number) => parseNumber(entities[i]?.state) != null;
  const listed = all.filter(answers);
  const silent = all.filter((n, i) => !answers(n, i));

  // Rule 2. Three cases, by the units the nodes actually report:
  // - one unit (or none): nothing to convert, print it on everything. A node
  //   with no unit of its own is taken to be in the same one.
  // - several, all of them W, kW or MW: convert to the first one listed, so
  //   the order of the nodes decides what the pane shows.
  // - several, with one we cannot convert (kW next to A): leave the numbers
  //   alone, print each node's own unit and give the totals none. The picture
  //   is still not comparable, but nothing on it is labelled falsely.
  const units = [...new Set(listed.map((n) => n.unit).filter(Boolean))];
  let unit = '';
  if (units.length <= 1) {
    unit = units[0] ?? '';
    for (const n of listed) n.unit = unit;
  } else if (units.every((u) => WATTS.has(u))) {
    unit = units[0];
    const perUnit = WATTS.get(unit)!;
    for (const n of listed) {
      // Multiply before dividing: 3200 W to kW stays exactly 3.2.
      if (n.unit) n.value = (n.value * WATTS.get(n.unit)!) / perUnit;
      n.unit = unit;
    }
  }

  // Rule 1. Nodes that stay keep their listed order, the ones that crossed
  // over go after them. Zero stays where it was listed.
  const out: SankeyInput = { sources: [], consumers: [], silent, unit };
  const stayed = listed.filter((n) => n.value >= 0);
  const crossed = listed.filter((n) => n.value < 0);
  for (const { asSource, ...n } of [...stayed, ...crossed]) {
    const onSourceSide = asSource === n.value >= 0;
    (onSourceSide ? out.sources : out.consumers).push({ ...n, value: Math.abs(n.value) });
  }
  return out;
}
