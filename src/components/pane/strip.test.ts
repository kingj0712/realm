import { describe, expect, it } from 'vitest';
import { stripGeometry, stripLabels } from './strip';

const boiler = { warn: { lt: 12, gt: 18 }, alarm: { lt: 8, gt: 25 } };

describe('stripGeometry', () => {
  it('needs a limit: a track with no band says nothing', () => {
    expect(stripGeometry({ value: 5, thresholds: {} })).toBeNull();
    expect(stripGeometry({ value: 5, thresholds: { warn: {} }, min: 0, max: 10 })).toBeNull();
  });

  it('ignores limits that leave no normal range, and limits that are not numbers', () => {
    expect(stripGeometry({ value: 5, thresholds: { warn: { lt: 20, gt: 10 } } })).toBeNull();
    expect(stripGeometry({ value: 5, thresholds: { warn: { gt: 'high' as never } } })).toBeNull();
  });

  it('uses the range of the instrument when it has one', () => {
    const g = stripGeometry({ value: 15, thresholds: boiler, min: 0, max: 30 })!;
    expect(g.band).toEqual({ from: 40, to: 60 });
    expect(g.pointer).toBe(50);
    expect(g.limits.map((l) => l.value)).toEqual([8, 12, 18, 25]);
    expect(g.zone).toBeNull();
    expect(g.scale.natural).toBe(true);
  });

  it('centers the band on 25 to 50% of a scale of its own', () => {
    for (const thresholds of [
      boiler,
      { warn: { lt: 68, gt: 72 } },
      { warn: { lt: 1, gt: 2 }, alarm: { gt: 90 } },
    ]) {
      const g = stripGeometry({ value: 70, thresholds })!;
      const share = g.band.to - g.band.from;
      expect(share).toBeGreaterThanOrEqual(24.9);
      expect(share).toBeLessThanOrEqual(50.1);
      expect((g.band.from + g.band.to) / 2).toBeCloseTo(50, 0);
    }
  });

  it('does not slide the scale about as the value moves', () => {
    const a = stripGeometry({ value: 13, thresholds: boiler })!;
    const b = stripGeometry({ value: 17, thresholds: boiler })!;
    expect(b.scale).toEqual(a.scale);
    expect(b.pointer).toBeGreaterThan(a.pointer);
  });

  it('lights the zone the pointer is in, amber then red', () => {
    const at = (value: number) => stripGeometry({ value, thresholds: boiler, min: 0, max: 30 })!.zone;
    expect(at(20)).toMatchObject({ status: 'warn', from: 60 });
    expect(at(20)!.to).toBeCloseTo(83.33);
    expect(at(27)).toMatchObject({ status: 'alarm', to: 100 });
    expect(at(10)).toMatchObject({ status: 'warn', to: 40 });
    expect(at(3)).toMatchObject({ status: 'alarm', from: 0 });
  });

  it('lights the right zone for a value exactly on a limit', () => {
    const tank = { warn: { lt: 25 }, alarm: { lt: 10 } };
    const at = (value: number, inclusive: boolean) =>
      stripGeometry({ value, thresholds: { ...tank, inclusive }, min: 0, max: 100 })!.zone;
    expect(at(25, true)).toEqual({ from: 10, to: 25, status: 'warn' });
    expect(at(10, true)).toEqual({ from: 0, to: 10, status: 'alarm' });
    expect(at(10, false)).toEqual({ from: 10, to: 25, status: 'warn' });
    expect(at(25, false)).toBeNull();
    const high = (value: number, inclusive: boolean) =>
      stripGeometry({ value, thresholds: { ...boiler, inclusive }, min: 0, max: 30 })!.zone;
    expect(high(18, true)).toMatchObject({ from: 60, status: 'warn' });
    expect(high(25, false)).toMatchObject({ from: 60, status: 'warn' });
    expect(high(25, true)).toMatchObject({ to: 100, status: 'alarm' });
  });

  it('rests the pointer on the end when the value is off the scale', () => {
    const g = stripGeometry({ value: 90, thresholds: boiler, min: 0, max: 30 })!;
    expect(g.pointer).toBe(100);
    expect(g.clamped).toBe(true);
    expect(g.zone).toMatchObject({ status: 'alarm', to: 100 });
  });

  it('draws one limit from zero, with the normal side as the band', () => {
    const cpu = stripGeometry({ value: 45, thresholds: { warn: { gt: 70 }, alarm: { gt: 85 } } })!;
    expect(cpu.scale.min).toBe(0);
    expect(cpu.band.from).toBe(0);
    expect(cpu.limits).toHaveLength(2);
    const salt = stripGeometry({ value: 60, thresholds: { warn: { lt: 25 } } })!;
    expect(salt.band.to).toBe(100);
    expect(salt.band.from).toBeCloseTo(30);
  });

  it('handles a limit below zero', () => {
    const freezer = stripGeometry({ value: -2, thresholds: { warn: { gt: -1 }, alarm: { gt: 5 } } })!;
    expect(freezer.pointer).toBeGreaterThan(0);
    expect(freezer.pointer).toBeLessThan(freezer.band.to);
  });
});

describe('stripLabels', () => {
  it('prints the band edges first and drops what would touch them', () => {
    const g = stripGeometry({
      value: 78,
      thresholds: { warn: { gt: 70 }, alarm: { gt: 85 } },
      min: 0,
      max: 100,
    })!;
    expect(stripLabels(g, 12).map((l) => l.value)).toEqual([0, 70, 85, 100]);
    expect(stripLabels(g, 22).map((l) => l.value)).toEqual([0, 70, 100]);
  });

  it('does not label the ends of a made-up scale', () => {
    const g = stripGeometry({ value: 15, thresholds: { warn: { lt: 12, gt: 18 } } })!;
    expect(stripLabels(g, 12).map((l) => l.value)).toEqual([12, 18]);
  });
});
