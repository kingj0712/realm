// What a machine with a program is doing and when it is done: a washer, a dryer,
// a dishwasher. Shared by the Laundry and Appliance panes.
//
// Notes to self:
// - The end is a point in time wherever the device gives one. A "0:48" that is
//   sent once and never again would stand still for 48 minutes.
// - "0:48" is hours and minutes. No machine that reports minutes and seconds has
//   turned up yet.
import type { FormatLocale } from '../../format/locale';
import { isZeroDuration } from '../../format/time';
import { formatNumber } from '../../format/value';
import type { HassEntity } from '../../types';
import { MINUTE_MS } from '../../hass/historySeries';

export type MachinePhase = 'working' | 'done' | 'fault' | 'rest';

const WORKING = new Set([
  'running',
  'run',
  'active',
  'on',
  'cooking',
  'preheating',
  'heating',
  'cooling',
  'washing',
  'rinsing',
  'spinning',
  'drying',
]);
const DONE = new Set(['done', 'finished', 'complete', 'completed', 'end', 'ended']);
const FAULT = new Set(['fault', 'error', 'failed', 'problem']);

export function phaseOf(state: string): MachinePhase {
  if (WORKING.has(state)) return 'working';
  if (DONE.has(state)) return 'done';
  return FAULT.has(state) ? 'fault' : 'rest';
}

// "0:48", "1:05:30", "1 h 5 min", 48 and "48" (minutes), in ms. Null for
// anything else, a dash included, and for nothing left.
export function parseRemaining(raw: unknown): number | null {
  if (typeof raw === 'number') return raw > 0 ? raw * MINUTE_MS : null;
  if (typeof raw !== 'string' || isZeroDuration(raw)) return null;
  const text = raw.trim();
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text) * MINUTE_MS;
  const clock = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (clock) return (Number(clock[1]) * 60 + Number(clock[2]) + Number(clock[3] ?? 0) / 60) * MINUTE_MS;
  const words = /^(?:(\d+)\s*h[a-z]*)?\s*(?:(\d+)\s*m[a-z]*)?$/i.exec(text);
  if (!words || (!words[1] && !words[2])) return null;
  return (Number(words[1] ?? 0) * 60 + Number(words[2] ?? 0)) * MINUTE_MS;
}

// Names real integrations give the end of a program.
const FINISH_ATTRIBUTES = ['completion_time', 'finish_time', 'finishes_at', 'end_time'];
// An end that passed this long ago belongs to the last program.
const OVERDUE_MS = 5 * MINUTE_MS;

export interface Cycle {
  // Whole minutes. 0 in the last one.
  minutesLeft: number;
  // Epoch ms. Null when all there is is a remaining time that went stale.
  finishAt: number | null;
  // How much of it is behind us, 0 to 1. Null when nobody knows when it began.
  share: number | null;
}

interface CycleInput {
  entity: HassEntity;
  // A sensor with the end as its state, if the device has one.
  finish?: HassEntity | null;
  // When it began, null when that is not known.
  startedAt: number | null;
  // The start of this minute.
  now: number;
}

export function readCycle({ entity, finish, startedAt, now }: CycleInput): Cycle | null {
  const stamps = [finish?.state, ...FINISH_ATTRIBUTES.map((name) => entity.attributes[name])];
  const at = stamps.map((s) => (typeof s === 'string' ? Date.parse(s) : NaN)).find(Number.isFinite);
  const remaining = parseRemaining(entity.attributes.time_remaining);
  const updated = Date.parse(entity.last_updated);
  const finishAt = at ?? (remaining != null && Number.isFinite(updated) ? updated + remaining : null);

  if (finishAt != null && finishAt >= now - OVERDUE_MS) {
    const total = startedAt == null ? 0 : finishAt - startedAt;
    return {
      minutesLeft: Math.max(0, Math.floor((finishAt - now) / MINUTE_MS)),
      finishAt,
      share: total > MINUTE_MS ? Math.min(1, Math.max(0, (now - startedAt!) / total)) : null,
    };
  }
  // The device said how long and has not said anything since. That is still the
  // best there is, without a time of day made out of it.
  return at == null && remaining != null
    ? { minutesLeft: Math.round(remaining / MINUTE_MS), finishAt: null, share: null }
    : null;
}

// "48" and "min", "2.5" and "h": what is left, as a number and its unit. No
// "1:25": beside a clock time that is one colon too many, and nobody can tell it
// from a minute and 25 seconds.
export function leftParts(minutes: number, locale?: FormatLocale): { value: string; unit: string } {
  if (minutes < 120) return { value: String(Math.max(1, minutes)), unit: 'min' };
  const hours = Math.round(minutes / 6) / 10;
  return { value: formatNumber(hours, Number.isInteger(hours) ? 0 : 1, locale), unit: 'h' };
}

// A program name, or null for the dashes and zeros that stand for none.
export function programOf(entity: HassEntity): string | null {
  const name = entity.attributes.cycle;
  return typeof name === 'string' && /[a-z0-9]/i.test(name) ? name : null;
}
