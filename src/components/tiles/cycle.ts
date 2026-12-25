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
import { formatNumber, parseNumber } from '../../format/value';
import type { HassEntity } from '../../types';
import { HOUR_MS, MINUTE_MS, type StateSegment } from '../../hass/historySeries';
import { heldSince, isKnownState } from '../pane/spells';

export type MachinePhase = 'working' | 'done' | 'fault' | 'rest';

// What machines say, taken from the integrations of Home Assistant 2026.12 (miele,
// whirlpool, smartthings, home_connect, lg_thinq). Every maker has words of its own,
// and one that is not here is a machine at rest: a running Miele stood still with a
// drum that did not turn, because it says in_use.
const WORKING = new Set(
  (
    'running run active on in_use started cooking preheating preheat heating cooling cooling_down ' +
    'washing wash main_wash pre_wash prewash soak soaking rinsing rinse spinning spin drying draining drain ' +
    'pre_drain air_wash steaming sanitizing refreshing cleaning autocleaning internal_care anti_crease ' +
    'wrinkle_prevent weight_sensing freeze_protection superheating supercooling superfreezing'
  ).split(' '),
);
// running_maincycle, cycle_washing, ai_rinse.
const WORKING_START = /^(running|cycle|ai)_/;
const DONE = new Set('done finished finish complete completed end ended program_ended'.split(' '));
const FAULT = new Set(
  (
    'fault error failed failure problem hard_stop_or_error power_failure exception actionrequired ' +
    'action_required'
  ).split(' '),
);

export function phaseOf(raw: string): MachinePhase {
  const state = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (DONE.has(state)) return 'done';
  if (FAULT.has(state)) return 'fault';
  return WORKING.has(state) || WORKING_START.test(state) ? 'working' : 'rest';
}

// A machine that is off, waits for its hour or stands still in the middle of a program
// can have an end in the future as well.
const WAITS = /delay|wait|sched|reserv|pause|programmed|not_connected|(^|_)off$/i;

// The same with the sensor that says when it is done. An end that is still to come is
// proof that a program runs, whatever word the machine has for it.
export function phaseWith(state: string, finish: HassEntity | null | undefined, now: number): MachinePhase {
  const phase = phaseOf(state);
  if (phase !== 'rest' || WAITS.test(state)) return phase;
  return (endOf(finish) ?? 0) > now ? 'working' : phase;
}

// When the program began. A washer goes through a word per stage, and rinsing is not
// where it started.
export function beganAt(entity: HassEntity, segments: readonly StateSegment[]): number | null {
  const phase = phaseOf(entity.state);
  const stages = segments.map((s) => ({ ...s, state: isKnownState(s.state) ? phaseOf(s.state) : s.state }));
  const { since, atLeast } = heldSince(phase, Date.parse(entity.last_changed), stages);
  return atLeast ? null : since;
}

// ---- when it is over -------------------------------------------------------------

const UNIT_MS: Record<string, number> = { s: 1000, sec: 1000, min: MINUTE_MS, h: HOUR_MS };
const STAMP = /^\d{4}-\d\d-\d\d[T ]\d/;
// Only a real point in time. Date.parse makes the year 2048 of "48", and a machine with
// 48 minutes to go was done in 184,250 hours.
const stampOf = (raw: unknown): number =>
  typeof raw === 'string' && STAMP.test(raw) ? Date.parse(raw) : NaN;

// The end a sensor stands for, from whatever it offers: a timer helper, the time it
// ends, or a number that counts down. Null when it does not say.
export function endOf(entity: HassEntity | null | undefined): number | null {
  if (!entity) return null;
  const { state, attributes } = entity;
  const left = parseNumber(state);
  let end = stampOf(state);
  if (entity.entity_id.startsWith('timer.')) {
    end = state === 'active' ? stampOf(attributes.finishes_at) : NaN;
  } else if (left != null) {
    const unit = UNIT_MS[String(attributes.unit_of_measurement ?? '')];
    if (unit && left > 0) end = Date.parse(entity.last_updated) + left * unit;
  }
  return Number.isFinite(end) ? end : null;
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
  // A sensor with the end, or with the minutes left, if the device has one.
  finish?: HassEntity | null;
  // When it began, null when that is not known.
  startedAt: number | null;
  // The start of this minute.
  now: number;
}

export function readCycle({ entity, finish, startedAt, now }: CycleInput): Cycle | null {
  const at =
    endOf(finish) ?? FINISH_ATTRIBUTES.map((name) => stampOf(entity.attributes[name])).find(Number.isFinite);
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
