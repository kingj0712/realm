import { describe, expect, it } from 'vitest';
import { SAMPLE_LAYOUTS } from '../sampleLayouts';
import type { LayoutItem } from '../types';
import { isSomebodys, isStillSamples } from './fitted';

const isSample = (id: string) => id.startsWith('sensor.sample');
const pane = (props: Record<string, unknown>, type = 'ValueTile'): LayoutItem => ({
  id: JSON.stringify(props),
  type,
  x: 0,
  y: 0,
  w: 3,
  h: 4,
  props,
});
const sample = pane({ entityId: 'sensor.sample_one' });
const own = pane({ entityId: 'sensor.mine' });

describe('a page of samples with something of your own on it', () => {
  it('knows which is which', () => {
    const mixed = pane({ rows: [{ entityId: 'sensor.sample_one' }, { entityId: 'sensor.mine' }] });
    const mine = [own, mixed, pane({ entityId: 'sensor.gone' }), pane({}, 'NoLongerThere')];
    expect(mine.map((item) => isSomebodys(item, isSample))).toEqual([true, true, true, true]);
    // A clock is in every template, and a header is what stands over it.
    const others = [sample, pane({}, 'ClockTile'), pane({ text: 'Climate' }, 'HeaderTile')];
    expect(others.map((item) => isSomebodys(item, isSample))).toEqual([false, false, false]);
  });

  it('takes a pane of a template for a sample, whatever this house calls its own', () => {
    const door = SAMPLE_LAYOUTS.flatMap(({ build }) => build()).find((item) =>
      JSON.stringify(item.props).includes('front_door'),
    )!;
    expect(isSomebodys(door, () => false)).toBe(false);
    expect(isSomebodys({ ...door, props: { ...door.props, label: 'Mine' } }, () => false)).toBe(true);
  });

  it('is offered as long as half of it is samples', () => {
    expect(isStillSamples([sample, sample, sample, own, own, own], isSample)).toBe(true);
    expect(isStillSamples([sample, sample, sample, own, own, own, own], isSample)).toBe(false);
    expect(isStillSamples([sample, sample], isSample)).toBe(false);
  });
});
