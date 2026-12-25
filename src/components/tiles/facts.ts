// The figures of a device that has no pane of its own, for a Button pane with room for
// two of them. Pure.
//
// Notes to self: a water heater there said ECO and offered to turn it off, and not how hot
// the water is. An update said UPDATE and not to what.
import { formatNumber, parseNumber } from '../../format/value';
import type { FormatLocale } from '../../format/locale';
import type { HassEntity } from '../../types';
import type { Stat } from '../pane';

const FIGURES: Record<string, ReadonlyArray<[label: string, attribute: string]>> = {
  climate: [
    ['Room', 'current_temperature'],
    ['Target', 'temperature'],
  ],
  water_heater: [
    ['Water', 'current_temperature'],
    ['Target', 'temperature'],
  ],
  humidifier: [
    ['Humidity', 'current_humidity'],
    ['Target', 'humidity'],
  ],
};
// The one that is offered first: half a phone has room for one of them.
const VERSIONS: ReadonlyArray<[label: string, attribute: string]> = [
  ['Latest', 'latest_version'],
  ['Installed', 'installed_version'],
];

export function factsOf(entity: HassEntity, locale?: FormatLocale): Stat[] {
  const { entity_id: id, attributes: a, state } = entity;
  const domain = id.slice(0, id.indexOf('.'));
  if (domain === 'update') {
    // Up to date, the two are the same.
    return VERSIONS.slice(state === 'on' ? 0 : 1).flatMap(([label, name]) =>
      typeof a[name] === 'string' && a[name] !== '' ? [{ label, value: a[name] }] : [],
    );
  }
  const unit =
    domain === 'humidifier' ? '%' : typeof a.temperature_unit === 'string' ? a.temperature_unit : '\u00b0';
  return (FIGURES[domain] ?? []).flatMap(([label, name]) => {
    const value = parseNumber(a[name]);
    if (value == null) return [];
    const digits = domain === 'humidifier' || Number.isInteger(value) ? 0 : 1;
    return [{ label, value: formatNumber(value, digits, locale), unit }];
  });
}
