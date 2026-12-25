import type { HassEntity } from '../types';

// Helpers and platforms whose state is a date, whatever their name. The second row has no
// state of its own: Home Assistant gives them the moment of the last time.
const DOMAINS = new Set([
  ...['date', 'datetime', 'input_datetime'],
  ...['button', 'input_button', 'scene', 'event', 'notify', 'image', 'conversation', 'stt', 'tts'],
]);
// Sensors that say so. (uptime is the moment of the last start, not a length.)
const CLASSES = new Set(['date', 'timestamp', 'uptime']);

// The date an entity stands for, as Home Assistant wrote it: "2026-12-27", or with a
// time. Null for everything else, a time of day alone included. Read it with
// parseHaDate or give it to a formatter, both know what to do with one that has no
// zone.
export function dateStateOf({ entity_id: id, state, attributes }: HassEntity): string | null {
  const dated = DOMAINS.has(id.slice(0, id.indexOf('.'))) || CLASSES.has(String(attributes.device_class));
  return dated && /^\d{4}-\d\d-\d\d/.test(state) ? state : null;
}
