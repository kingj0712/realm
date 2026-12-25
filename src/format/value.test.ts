import { beforeEach, describe, expect, it } from 'vitest';
import type { HassEntity } from '../types';
import {
  NNBSP,
  decimalsFor,
  formatCompact,
  formatDelta,
  formatNumber,
  joinUnitText,
  parseNumber,
  resetDecimalsCache,
  resolveDecimals,
  isTightUnit,
} from './value';

function sensor(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: '2026-12-24T12:00:00+00:00',
    last_updated: '2026-12-24T12:00:00+00:00',
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

// The magnitude rule remembers its answers for the life of the page, so
// every test starts with nothing remembered.
beforeEach(() => resetDecimalsCache());

describe('joinUnitText', () => {
  it('puts a narrow no-break space between a number and its unit', () => {
    expect(joinUnitText('2.4', 'kW')).toBe(`2.4${NNBSP}kW`);
    expect(joinUnitText('54.3', '°F')).toBe(`54.3${NNBSP}°F`);
    expect(NNBSP).toBe('\u202F');
  });

  it('keeps percent and the bare degree sign tight against the number', () => {
    expect(joinUnitText('78', '%')).toBe('78%');
    expect(joinUnitText('247', '°')).toBe('247°');
  });

  it('returns the number alone when there is no unit', () => {
    expect(joinUnitText('12')).toBe('12');
    expect(joinUnitText('12', '')).toBe('12');
    expect(joinUnitText('12', null)).toBe('12');
  });

  it('never changes the case of a unit', () => {
    // mW and MW are a factor of a billion apart.
    expect(joinUnitText('5', 'mW')).toBe(`5${NNBSP}mW`);
    expect(joinUnitText('5', 'MW')).toBe(`5${NNBSP}MW`);
    expect(joinUnitText('38', 'kWh')).toBe(`38${NNBSP}kWh`);
  });
});

describe('isTightUnit', () => {
  it('closes the gap for the same units joinUnitText keeps tight', () => {
    expect(isTightUnit('%')).toBe(true);
    expect(isTightUnit('°')).toBe(true);
    expect(isTightUnit('°F')).toBe(false);
  });
});

describe('parseNumber', () => {
  it('reads numbers and numeric strings', () => {
    expect(parseNumber(942.1)).toBe(942.1);
    expect(parseNumber('54.3')).toBe(54.3);
    expect(parseNumber(' 12 ')).toBe(12);
    expect(parseNumber('-0.5')).toBe(-0.5);
    expect(parseNumber('0')).toBe(0);
    expect(parseNumber('1e3')).toBe(1000);
  });

  it('reads the other ways a decimal number gets written', () => {
    // Python prints small floats like this, and HA passes them through.
    expect(parseNumber('1e-05')).toBe(0.00001);
    expect(parseNumber('2.5E+3')).toBe(2500);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('5.')).toBe(5);
    expect(parseNumber('+3')).toBe(3);
    expect(parseNumber('-12.50')).toBe(-12.5);
  });

  it('rejects hex, binary and octal text', () => {
    // Number('0x1A') is 26. A tag id or a firmware code that happens to look
    // like a literal is text, and must not be shown or charted as a reading.
    expect(parseNumber('0x1A')).toBeNull();
    expect(parseNumber('0X1a')).toBeNull();
    expect(parseNumber('0b101')).toBeNull();
    expect(parseNumber('0o17')).toBeNull();
    expect(parseNumber('-0x10')).toBeNull();
    expect(parseNumber('1_000')).toBeNull();
    expect(parseNumber('1,5')).toBeNull();
    expect(parseNumber('e5')).toBeNull();
    expect(parseNumber('.')).toBeNull();
    expect(parseNumber('--1')).toBeNull();
  });

  it('rejects text that only starts like a number', () => {
    // parseFloat would say 2026 and 12 here.
    expect(parseNumber('2026-05-14')).toBeNull();
    expect(parseNumber('12 of 30')).toBeNull();
    expect(parseNumber('3:45')).toBeNull();
  });

  it('rejects words, blanks and things that are not numbers at all', () => {
    expect(parseNumber('unavailable')).toBeNull();
    expect(parseNumber('on')).toBeNull();
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('   ')).toBeNull();
    expect(parseNumber(undefined)).toBeNull();
    expect(parseNumber(null)).toBeNull();
    expect(parseNumber(true)).toBeNull();
    expect(parseNumber(NaN)).toBeNull();
    expect(parseNumber(Infinity)).toBeNull();
    expect(parseNumber('Infinity')).toBeNull();
  });
});

describe('resolveDecimals, order of precedence', () => {
  it('uses the HA display precision before anything else', () => {
    // % says 0 and the device class says 0, and this one measures finer.
    expect(
      resolveDecimals({ key: 's', unit: '%', deviceClass: 'humidity', displayPrecision: 2, reference: 40.4 }),
    ).toBe(1);
    expect(resolveDecimals({ key: 's', unit: 'kW', displayPrecision: 0 })).toBe(0);
  });

  // What Home Assistant sends when nobody has said anything.
  it.each<[text: string, state: string, unit: string, deviceClass: string | null, decimals: number]>([
    ['34 min', '34', 'min', 'duration', 0],
    ['46.2 psi', '46.2', 'psi', 'pressure', 1],
    ['46.0 psi', '46', 'psi', 'pressure', 1],
    ['87.4 lb', '87.4', 'lb', 'weight', 1],
    ['4 gal/min', '4', 'gal/min', 'volume_flow_rate', 0],
    ['4.25 gal/min', '4.25', 'gal/min', 'volume_flow_rate', 2],
    ['1204 L', '1204.38', 'L', 'volume', 0],
    ['3.12 kWh', '3.12', 'kWh', 'energy', 2],
    ['0.04 in', '0.04', 'in', 'precipitation', 2],
    ['21.4 °C', '21.37', '°C', 'temperature', 1],
    ['12.50 €', '12.5', '€', 'monetary', 2],
  ])('takes two decimals of Home Assistant for a limit: %s', (_, state, unit, deviceClass, decimals) => {
    const entity = sensor('sensor.x', state, { unit_of_measurement: unit, device_class: deviceClass });
    expect(decimalsFor(entity, { displayPrecision: 2 })).toBe(decimals);
    // Fewer are fewer.
    expect(decimalsFor(entity, { displayPrecision: 0 })).toBe(0);
  });

  it.each<[text: string, state: string, unit: string, deviceClass: string | null, set: number]>([
    ['0.0004', '0.0004', 'gal/min', 'volume_flow_rate', 4],
    ['1.012', '1.012', 'SG', null, 3],
    ['0.1234', '0.1234', 'USD/kWh', null, 4],
    ['1,204.4', '1204.383', 'kWh', 'energy', 3],
    ['12.06', '12.06', 'V', 'voltage', 2],
    ['50.02', '50.02', 'Hz', 'frequency', 2],
    ['120.4', '120.41', 'V', 'voltage', 2],
    // A price, also without the class for it. And three letters that are none.
    ['123.45', '123.45', 'USD', null, 2],
    ['12.50', '12.5', 'EUR', null, 2],
    ['12.50', '12.5', '$', null, 2],
    ['1,250', '1250.4', 'RPM', null, 2],
  ])('shows what somebody has set a finer precision for: %s', (text, state, unit, deviceClass, set) => {
    const entity = sensor('sensor.fine', state, { unit_of_measurement: unit, device_class: deviceClass });
    const decimals = decimalsFor(entity, { displayPrecision: set });
    expect(formatNumber(Number(state), decimals, { language: 'en', number_format: 'comma_decimal' })).toBe(
      text,
    );
  });

  it('is no zero after midnight for a meter that was large the day before', () => {
    const at = (state: string, set: number | undefined) =>
      decimalsFor(sensor(`sensor.day${set}`, state, { unit_of_measurement: 'gal' }), {
        displayPrecision: set,
      });
    expect(['132.5', '0', '0.42', '1.5', '14.25', '132.5'].map((s) => at(s, 2))).toEqual([0, 0, 2, 2, 1, 1]);
    expect(['132.5', '0', '0.42', '1.5'].map((s) => at(s, undefined))).toEqual([0, 0, 2, 2]);
    // And reads as it did the day before when it is as large again.
    expect(['14.25', '140.5', '1204.5', '99.8'].map((s) => at(s, undefined))).toEqual([1, 0, 0, 0]);
  });

  it('does not jitter, neither with the size nor with a zero at the end', () => {
    const at = (state: string) =>
      decimalsFor(sensor('sensor.y', state, { unit_of_measurement: 'L' }), { displayPrecision: 2 });
    expect(['34', '34.5', '34', '120.5', '0'].map(at)).toEqual([0, 1, 1, 1, 1]);
  });

  it('ignores a display precision that is null or not a number', () => {
    expect(resolveDecimals({ key: 's', unit: 'kW', displayPrecision: null })).toBe(1);
    expect(resolveDecimals({ key: 's', unit: 'kW', displayPrecision: NaN })).toBe(1);
  });

  it('keeps a display precision inside a sane range', () => {
    expect(resolveDecimals({ key: 's', displayPrecision: 40 })).toBe(6);
    expect(resolveDecimals({ key: 's', displayPrecision: -3 })).toBe(0);
    expect(resolveDecimals({ key: 's', displayPrecision: 1.6 })).toBe(2);
  });

  it('uses the device class before the unit', () => {
    // A battery in volts would be 1 by magnitude, but batteries are whole numbers here.
    expect(resolveDecimals({ key: 's', unit: 'V', deviceClass: 'battery', reference: 3.7 })).toBe(0);
    expect(resolveDecimals({ key: 's', unit: '%', deviceClass: 'humidity' })).toBe(0);
    // A temperature in a unit the table does not list still gets one decimal.
    expect(resolveDecimals({ key: 's', unit: '°Re', deviceClass: 'temperature', reference: 400 })).toBe(1);
  });

  it('uses the unit table before the magnitude rule', () => {
    // 2400 W would be 0 by magnitude too, but 0.4 kW must not become 2 decimals.
    expect(resolveDecimals({ key: 's', unit: 'kW', reference: 0.4 })).toBe(1);
    expect(resolveDecimals({ key: 's', unit: 'psi', reference: 250 })).toBe(1);
    expect(resolveDecimals({ key: 's', unit: 'inHg', reference: 29.92 })).toBe(2);
  });

  it('falls back to the magnitude rule for a unit it does not know', () => {
    expect(resolveDecimals({ key: 'a', unit: 'Mbps', reference: 942 })).toBe(0);
    expect(resolveDecimals({ key: 'b', unit: 'Mbps', reference: 35.8 })).toBe(1);
    expect(resolveDecimals({ key: 'c', unit: 'in', reference: 0.04 })).toBe(2);
  });
});

describe('resolveDecimals, unit table', () => {
  it.each([
    ['%', 0],
    ['W', 0],
    ['hPa', 0],
    ['mi', 0],
    ['ms', 0],
    ['kW', 1],
    ['kWh', 1],
    ['psi', 1],
    ['lb', 1],
    ['°F', 1],
    ['°C', 1],
    ['inHg', 2],
  ])('%s gets %i decimals', (unit, expected) => {
    expect(resolveDecimals({ key: 's', unit })).toBe(expected);
  });

  it('matches units exactly as HA spells them', () => {
    // 'KW' is not a unit HA sends. It must not pick up kW's row.
    expect(resolveDecimals({ key: 'a', unit: 'KW', reference: 500 })).toBe(0);
    expect(resolveDecimals({ key: 'b', unit: 'kw', reference: 500 })).toBe(0);
  });

  it('is not fooled by a unit named like an Object method', () => {
    expect(resolveDecimals({ key: 's', unit: 'constructor', reference: 5 })).toBe(1);
    expect(resolveDecimals({ key: 's2', unit: 'toString', deviceClass: 'valueOf', reference: 5 })).toBe(1);
  });
});

describe('resolveDecimals, magnitude rule', () => {
  it('gives whole numbers from 100 up, one decimal below, two under 1', () => {
    expect(resolveDecimals({ key: 'a', reference: 100 })).toBe(0);
    expect(resolveDecimals({ key: 'b', reference: 99.9 })).toBe(1);
    expect(resolveDecimals({ key: 'c', reference: 1 })).toBe(1);
    expect(resolveDecimals({ key: 'd', reference: 0.99 })).toBe(2);
    expect(resolveDecimals({ key: 'e', reference: 4200 })).toBe(0);
  });

  it('measures the size of the number, not its sign', () => {
    expect(resolveDecimals({ key: 'a', reference: -250 })).toBe(0);
    expect(resolveDecimals({ key: 'b', reference: -0.5 })).toBe(2);
  });

  it('gives zero the middle answer, since zero says nothing about scale', () => {
    expect(resolveDecimals({ key: 'a', reference: 0 })).toBe(1);
    expect(resolveDecimals({ key: 'b', reference: -0 })).toBe(1);
  });

  it('does not let a reading of zero make the decision', () => {
    // A rain gauge starts the day at 0. If that 0 were remembered, 0.04 in
    // would print as "0.0" for the rest of the session.
    expect(resolveDecimals({ key: 'sensor.rain', unit: 'in', reference: 0 })).toBe(1);
    expect(resolveDecimals({ key: 'sensor.rain', unit: 'in', reference: 0.04 })).toBe(2);
    // Decided now, and back at zero it stays decided.
    expect(resolveDecimals({ key: 'sensor.rain', unit: 'in', reference: 0 })).toBe(2);
    expect(resolveDecimals({ key: 'sensor.rain', unit: 'in', reference: 1.2 })).toBe(2);
    // Same for a line that reads 0 Mbps before its first real result.
    expect(resolveDecimals({ key: 'speed', unit: 'Mbps', reference: 0 })).toBe(1);
    expect(resolveDecimals({ key: 'speed', unit: 'Mbps', reference: 942 })).toBe(0);
  });

  it('decides once per key, so digits do not jitter when a value crosses 100', () => {
    expect(resolveDecimals({ key: 'sensor.flow', unit: 'gpm', reference: 99.8 })).toBe(1);
    // The same sensor now reads 100.2. Still one decimal.
    expect(resolveDecimals({ key: 'sensor.flow', unit: 'gpm', reference: 100.2 })).toBe(1);
    expect(resolveDecimals({ key: 'sensor.flow', unit: 'gpm', reference: 4000 })).toBe(1);
    // And the other way round for a sensor first seen above 100.
    expect(resolveDecimals({ key: 'sensor.big', unit: 'gpm', reference: 120 })).toBe(0);
    expect(resolveDecimals({ key: 'sensor.big', unit: 'gpm', reference: 80 })).toBe(0);
  });

  it('keeps separate decisions for separate keys and for a changed unit', () => {
    expect(resolveDecimals({ key: 'one', unit: 'gpm', reference: 500 })).toBe(0);
    expect(resolveDecimals({ key: 'two', unit: 'gpm', reference: 5 })).toBe(1);
    // Same sensor, now reporting in another unit: a fresh decision.
    expect(resolveDecimals({ key: 'one', unit: 'lpm', reference: 5 })).toBe(1);
    expect(resolveDecimals({ key: 'one', unit: 'gpm', reference: 5 })).toBe(0);
  });

  it('answers without remembering when there is nothing to measure yet', () => {
    expect(resolveDecimals({ key: 'late' })).toBe(1);
    expect(resolveDecimals({ key: 'late', reference: null })).toBe(1);
    expect(resolveDecimals({ key: 'late', reference: NaN })).toBe(1);
    // The first real reading still gets to decide.
    expect(resolveDecimals({ key: 'late', reference: 640 })).toBe(0);
  });

  it('forgets everything on reset', () => {
    expect(resolveDecimals({ key: 'k', reference: 500 })).toBe(0);
    resetDecimalsCache();
    expect(resolveDecimals({ key: 'k', reference: 5 })).toBe(1);
  });
});

describe('decimalsFor', () => {
  it('reads unit and device class from the entity', () => {
    expect(decimalsFor(sensor('sensor.t', '54.3', { unit_of_measurement: '°F' }))).toBe(1);
    expect(decimalsFor(sensor('sensor.h', '78.4', { unit_of_measurement: '%' }))).toBe(0);
    expect(
      decimalsFor(sensor('sensor.b', '3.71', { unit_of_measurement: 'V', device_class: 'battery' })),
    ).toBe(0);
    expect(decimalsFor(sensor('sensor.p', '2.4', { unit_of_measurement: 'kW' }))).toBe(1);
  });

  it('lets the registry precision win', () => {
    const humidity = sensor('sensor.h', '78.4', { unit_of_measurement: '%', device_class: 'humidity' });
    expect(decimalsFor(humidity, { displayPrecision: 1 })).toBe(1);
    expect(decimalsFor(humidity, { displayPrecision: null })).toBe(0);
    expect(decimalsFor(humidity)).toBe(0);
  });

  it('sizes an unknown unit by the first state it sees and then holds it', () => {
    expect(decimalsFor(sensor('sensor.sump', '12.4', { unit_of_measurement: 'in' }))).toBe(1);
    expect(decimalsFor(sensor('sensor.sump', '112.4', { unit_of_measurement: 'in' }))).toBe(1);
  });

  it('takes an explicit reference over the live state', () => {
    // Shown beside a 942 reading, so sized like it.
    expect(
      decimalsFor(sensor('sensor.up', '35.8', { unit_of_measurement: 'Mbps' }), { reference: 942 }),
    ).toBe(0);
  });

  it('does not remember a decision made on a state that is not a number', () => {
    expect(decimalsFor(sensor('sensor.x', 'unavailable'))).toBe(1);
    expect(decimalsFor(sensor('sensor.x', '250'))).toBe(0);
  });

  it('ignores attributes of the wrong type', () => {
    expect(
      decimalsFor(sensor('sensor.odd', '5', { unit_of_measurement: 7, device_class: ['battery'] })),
    ).toBe(1);
  });
});

describe('formatNumber', () => {
  const us = { language: 'en', number_format: 'comma_decimal' };

  it('prints exactly the decimals it is given', () => {
    expect(formatNumber(54.34, 1, us)).toBe('54.3');
    expect(formatNumber(54, 1, us)).toBe('54.0');
    expect(formatNumber(54.36, 0, us)).toBe('54');
    expect(formatNumber(29.921, 2, us)).toBe('29.92');
  });

  it('rounds, it does not cut', () => {
    expect(formatNumber(35.86, 1, us)).toBe('35.9');
    expect(formatNumber(35.8, 0, us)).toBe('36');
    expect(formatNumber(99.96, 1, us)).toBe('100.0');
  });

  it('never prints a negative zero', () => {
    expect(formatNumber(-0.04, 1, us)).toBe('0.0');
    expect(formatNumber(-0.4, 0, us)).toBe('0');
    expect(formatNumber(-0, 0, us)).toBe('0');
    // A real negative keeps its sign.
    expect(formatNumber(-0.06, 1, us)).toBe('-0.1');
    expect(formatNumber(-12.5, 1, us)).toBe('-12.5');
  });

  it('follows the Number format setting of the HA profile', () => {
    expect(formatNumber(1234.5, 1, { language: 'en', number_format: 'comma_decimal' })).toBe('1,234.5');
    expect(formatNumber(1234.5, 1, { language: 'en', number_format: 'decimal_comma' })).toBe('1.234,5');
    expect(formatNumber(1234.5, 1, { language: 'en', number_format: 'none' })).toBe('1234.5');
    // French groups with a narrow no-break space; only check the decimal comma
    // and that the thousands are separated by something that is not a digit.
    expect(formatNumber(1234.5, 1, { language: 'en', number_format: 'space_comma' })).toMatch(/^1\D234,5$/);
  });

  it('follows the HA language when the setting is "language"', () => {
    expect(formatNumber(1234.5, 1, { language: 'de', number_format: 'language' })).toBe('1.234,5');
    expect(formatNumber(1234.5, 1, { language: 'en-US', number_format: 'language' })).toBe('1,234.5');
    // No number_format at all behaves the same way.
    expect(formatNumber(0.5, 1, { language: 'de' })).toBe('0,5');
  });

  it('works with no locale at all', () => {
    // Whatever the machine's language is, 12.5 at one decimal has these digits.
    expect(formatNumber(12.5, 1)).toMatch(/^12\D5$/);
    expect(formatNumber(7, 0)).toBe('7');
  });

  it('survives a language tag that is not a language', () => {
    expect(formatNumber(7.25, 1, { language: 'not a language!' })).toMatch(/^7\D[23]$/);
  });

  it('returns an empty string for something that is not a finite number', () => {
    expect(formatNumber(NaN, 1, us)).toBe('');
    expect(formatNumber(Infinity, 1, us)).toBe('');
  });

  it('keeps the decimals inside a sane range', () => {
    expect(formatNumber(1.23456789, 40, us)).toBe('1.234568');
    expect(formatNumber(1.5, -2, us)).toBe('2');
  });
});

describe('formatDelta', () => {
  it('signs a change and leaves no change unsigned', () => {
    expect(formatDelta(0.34, 1)).toBe('+0.3');
    expect(formatDelta(-2.1, 1)).toBe('\u22122.1');
    expect(formatDelta(0, 1)).toBe('0.0');
  });

  it('judges the sign on the number it prints', () => {
    expect(formatDelta(-0.04, 1)).toBe('0.0');
    expect(formatDelta(NaN, 1)).toBe('');
  });
});

describe('formatCompact', () => {
  it('keeps three digits of a number that has no room', () => {
    expect(formatCompact(1_234_567.9, { language: 'en', number_format: 'comma_decimal' } as never)).toBe(
      '1.23M',
    );
    expect(formatCompact(12_345, { language: 'en', number_format: 'comma_decimal' } as never)).toBe('12.3K');
    expect(formatCompact(NaN)).toBe('');
  });
});
