import { formatWhen } from '../format/time';
import type { FormatLocale } from '../format/locale';
import type { HassEntity } from '../types';

// Everything an entity carries, for whoever is chasing an integration: last in the
// detail window, and folded.

// Said already: in the title, by the glyph, or as a picture.
const SHOWN = new Set(['friendly_name', 'icon', 'entity_picture']);

// 2026-12-25T02:30:28.705Z. A moment printed as it is stored is in London time, and an
// oven timer that ends tonight then ends tomorrow.
const STAMP = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/;

function write(value: unknown, locale?: FormatLocale): string {
  if (value == null) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return STAMP.test(value) ? formatWhen(value, { locale }) || value : value;
  if (Array.isArray(value)) {
    const plain = value.every((v) => v === null || typeof v !== 'object');
    return plain ? value.map((v) => write(v, locale)).join(', ') : `${value.length} entries`;
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function attributeRows(
  { state, attributes }: HassEntity,
  locale?: FormatLocale,
): Array<[name: string, value: string]> {
  const rows = Object.entries({ state, ...attributes }).filter(([name]) => !SHOWN.has(name));
  return rows.map(([name, value]) => [name, write(value, locale)]);
}
