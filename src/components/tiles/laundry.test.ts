import { describe, expect, it } from 'vitest';
import { planMachines } from './laundry';

describe('planMachines', () => {
  it('draws two big drums side by side in a regular pane', () => {
    const p = planMachines(312, 168, 2);
    expect(p).toMatchObject({ form: 'stack', columns: 2 });
    expect(p.drumPx).toBeGreaterThanOrEqual(100);
  });

  it('keeps the drums in a short pane, and drops them where they would be a dot', () => {
    expect(planMachines(312, 64, 2)).toMatchObject({ form: 'side', columns: 2, big: false });
    expect(planMachines(218, 64, 2)).toMatchObject({ form: 'line' });
    expect(planMachines(151, 64, 2)).toMatchObject({ form: 'line' });
  });

  it('puts them under each other in a tall pane and in a phone half pane', () => {
    expect(planMachines(312, 280, 2)).toMatchObject({ form: 'side', columns: 1, big: true, lines: 2 });
    expect(planMachines(151, 168, 2)).toMatchObject({ form: 'side', columns: 1, big: false });
  });

  it('leaves the second line out of a row that has no height for it', () => {
    expect(planMachines(312, 112, 2)).toMatchObject({ columns: 1, lines: 0, tail: true });
    // On a phone there is no room behind the time either.
    expect(planMachines(151, 112, 2)).toMatchObject({ columns: 1, lines: 0, tail: false });
  });

  it('adds the last days where the drums leave room for them', () => {
    expect(planMachines(656, 168, 2).days).toBe(0);
    expect(planMachines(656, 280, 2)).toMatchObject({ days: 5, daysBeside: false });
    // One machine in a wide pane has them to its right.
    expect(planMachines(656, 168, 1)).toMatchObject({ days: 7, daysBeside: true });
  });

  it('never draws a drum bigger than its place', () => {
    for (const [w, h] of [
      [312, 64],
      [312, 112],
      [312, 168],
      [312, 280],
      [218, 168],
      [151, 168],
      [151, 280],
      [656, 64],
      [656, 168],
      [656, 280],
      [1344, 64],
    ]) {
      for (const n of [1, 2]) {
        const p = planMachines(w, h, n);
        const rows = Math.ceil(n / p.columns);
        expect(p.drumPx * rows + (rows - 1) * 16, `${n} in ${w}x${h}`).toBeLessThanOrEqual(h);
        expect(p.drumPx * p.columns + (p.columns - 1) * 32).toBeLessThanOrEqual(w);
      }
    }
  });
});
