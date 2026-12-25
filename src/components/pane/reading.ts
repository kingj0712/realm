import { meterKind, type MeterKind } from '../../hass/historySeries';
import type { HassEnv } from '../../hass';
import { isSecret } from '../../format/stateText';
import { decimalsFor, formatCompact, formatNumber, parseNumber } from '../../format/value';
import type { HassEntity } from '../../types';

// An entity's state as a number, with everything needed to print it and its
// history the same way.
export interface Reading {
  value: number;
  text: string;
  // The same number written shorter, for a pane too small for it: without its
  // decimals, then as 1.23M. Longest first.
  shorter: readonly string[];
  unit: string;
  decimals: number;
  // Any other reading of the same quantity (a high, an average).
  format: (value: number) => string;
  // A limit or a scale end. Somebody typed these, so 18 is printed as 18 and
  // not as 18.0 to match the hero.
  formatLimit: (value: number) => string;
  // A running total. Its high is what it shows now, its low what it showed then, and
  // its average is of nothing: all there is to say is how much it counted.
  meter: MeterKind | null;
}

// Null when the state is a word. `precision` is the pane's own setting.
export function readingOf(entity: HassEntity, env: HassEnv, precision?: number): Reading | null {
  const value = isSecret(entity) ? null : parseNumber(entity.state);
  if (value == null) return null;
  const decimals =
    precision ??
    decimalsFor(entity, { displayPrecision: env.entities?.[entity.entity_id]?.display_precision });
  const format = (v: number) => formatNumber(v, decimals, env.locale);
  const formatLimit = (v: number) =>
    formatNumber(v, Number.isInteger(v) ? 0 : Math.max(1, decimals), env.locale);
  const unit = entity.attributes.unit_of_measurement;
  return {
    value,
    text: format(value),
    shorter: [formatNumber(value, 0, env.locale), formatCompact(value, env.locale)],
    unit: typeof unit === 'string' ? unit : '',
    decimals,
    format,
    formatLimit,
    meter: meterKind(entity.attributes),
  };
}

export const attrText = (entity: HassEntity, name: string): string | undefined => {
  const v = entity.attributes[name];
  return typeof v === 'string' ? v : undefined;
};
