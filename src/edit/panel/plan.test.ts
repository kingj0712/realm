import { describe, expect, it } from 'vitest';
import { lookOfType } from '../looks';
import { TILE_REGISTRY } from '../tileRegistry';
import { planOf, propsIn } from './plan';
import { rowKindOf } from './rowKinds';

describe('every field of every type has one place in the panel', () => {
  it.each(TILE_REGISTRY.map((meta) => [meta.type, meta] as const))('%s', (type, { schema, defaultProps }) => {
    const plan = planOf(type);
    expect(propsIn(plan).sort()).toEqual(Object.keys(schema).sort());
    // A prop a new pane comes with is one somebody can change. These two do nothing any
    // more, or are said by what is in the list.
    const kept = Object.keys(defaultProps).filter((prop) => !['accent'].includes(prop));
    expect(Object.keys(schema)).toEqual(expect.arrayContaining(kept));
    for (const { kind, rowKind, options, label } of Object.values(schema)) {
      if (kind === 'rows') expect(rowKindOf(rowKind)).toBeDefined();
      if (kind === 'select') expect(options?.length).toBeGreaterThan(0);
      // Plain words, and no names from the code.
      expect(label).toMatch(/^[A-Z][^{}_[\]]*$/);
      expect(label).not.toMatch(/\b(entity id|tile|JSON|prop|widget)\b/i);
    }
  });
});

it('knows what a pane is about', () => {
  expect(planOf('GaugeTile')).toMatchObject({ main: 'entityId', limits: 'both', hasScale: true });
  expect(planOf('TankTile')).toMatchObject({ limits: 'low', hasScale: false });
  // The most telling place of a car first, as its look has them.
  expect(planOf('VehicleTile').parts.slice(0, 2)).toEqual(['rangeEntityId', 'chargingEntityId']);
  expect(planOf('MultiMetricTile')).toMatchObject({ first: ['metrics'] });
  expect(planOf('MultiMetricTile').main).toBeUndefined();
  expect(planOf('HeaderTile').first).toEqual(['text', 'subtitle']);
  // How many lines it shows, and no scale.
  expect(planOf('CalendarTile')).toMatchObject({ hasScale: false, more: ['max'] });
  expect(planOf('GoneTile')).toMatchObject({ first: [], more: [] });
});

it('a look that takes limits or a scale has the fields for them', () => {
  for (const { type } of TILE_REGISTRY) {
    const { takes = [] } = lookOfType(type)!;
    const plan = planOf(type);
    expect(plan.limits, type).toBe(takes.includes('limits') ? 'both' : takes.includes('low') ? 'low' : null);
    expect(plan.hasScale, type).toBe(takes.includes('scale'));
  }
});
