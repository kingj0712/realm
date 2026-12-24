import { describe, expect, it } from 'vitest';
import { rateFactor } from './rate';

describe('rateFactor', () => {
  it('knows bits from bytes', () => {
    expect(117.5 * rateFactor('MB/s', 'Mbit/s')!).toBe(940);
    expect(rateFactor('kbit/s', 'Mbps')).toBeCloseTo(0.001);
    expect(rateFactor('Mbit/s', 'Mbps')).toBe(1);
  });

  it('does not guess', () => {
    expect(rateFactor('widgets/s', 'Mbps')).toBeNull();
    expect(rateFactor('', 'Mbps')).toBeNull();
    // The same unknown unit twice needs no conversion.
    expect(rateFactor('widgets/s', 'widgets/s')).toBe(1);
  });
});
