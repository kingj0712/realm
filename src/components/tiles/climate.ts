// What a climate entity says, and the commands for it. Pure. The panes are in
// climatePane.tsx.
import { stateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';

export interface Climate {
  mode: string;
  // What it is doing right now. Null when the integration does not say, and that
  // is common: the mode alone does not tell whether the burner is on.
  action: string | null;
  current: number | null;
  // One setpoint, or two in Heat/Cool. Never both.
  target: number | null;
  range: { low: number; high: number } | null;
  humidity: number | null;
  unit: string;
  min: number;
  max: number;
  step: number;
  modes: string[];
  fanModes: string[];
  fanMode: string;
  presets: string[];
  preset: string;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : [];

// `step` is the pane's own setting and wins.
export function readClimate({ state, attributes: a }: HassEntity, step?: number): Climate {
  const low = num(a.target_temp_low);
  const high = num(a.target_temp_high);
  const range = low != null && high != null && low < high ? { low, high } : null;
  // Home Assistant leaves the setpoint that does not apply in this mode at null,
  // but some integrations send all three. Two of them count only in Heat/Cool.
  const both = range != null && (state === 'heat_cool' || num(a.temperature) == null);
  return {
    mode: state,
    action: text(a.hvac_action) || null,
    current: num(a.current_temperature),
    target: both ? null : num(a.temperature),
    range: both ? range : null,
    humidity: num(a.current_humidity),
    // A thermostat says its unit under a name of its own, and older ones do not say
    // it at all. A bare degree sign is not a guess.
    unit: text(a.temperature_unit) || text(a.unit_of_measurement) || '\u00b0',
    min: num(a.min_temp) ?? 45,
    max: num(a.max_temp) ?? 95,
    step: step || num(a.target_temp_step) || 1,
    modes: list(a.hvac_modes),
    fanModes: list(a.fan_modes),
    fanMode: text(a.fan_mode),
    presets: list(a.preset_modes),
    preset: text(a.preset_mode),
  };
}

const WORDS: Record<string, string> = { fan: 'Fan running' };
export const actionWord = (action: string): string => WORDS[action] ?? stateText('climate', action);

// The setpoint it is working toward and has not reached yet. Null when it rests, and when
// the room is past it: a heat pump can go on for a while after that.
export function goalOf(c: Climate): number | null {
  const work = workOf(c);
  const goal =
    work === 'heat' ? (c.target ?? c.range?.low) : work === 'cool' ? (c.target ?? c.range?.high) : null;
  if (goal == null || c.current == null) return null;
  return (work === 'cool' ? c.current > goal : c.current < goal) ? goal : null;
}

// The line under the room temperature: what it is doing, and how far it still has
// to go. That number is the one a reader would otherwise work out by hand.
// `format` writes a temperature.
export function climateLine(c: Climate, format: (v: number) => string): string {
  if (c.mode === 'off') return 'Off';
  const word = c.action ? actionWord(c.action) : `Set to ${stateText('climate', c.mode).toLowerCase()}`;
  const goal = goalOf(c);
  return goal == null ? word : `${word}, ${format(Math.abs(goal - c.current!))}\u00b0 to go`;
}

// Which glyph stands for what it does. Null when it is resting.
export type ClimateWork = 'heat' | 'cool' | null;
export function workOf({ mode, action }: Climate): ClimateWork {
  if (mode === 'off') return null;
  if (action === 'heating' || action === 'preheating') return 'heat';
  return action === 'cooling' ? 'cool' : null;
}

// The marks of its scale: every five degrees, or every one on a short range.
export function marksOf(min: number, max: number): number[] {
  const step = max - min > 12 ? 5 : 1;
  const out: number[] = [];
  for (let m = Math.ceil(min / step) * step; m <= max; m += step) out.push(m);
  return out;
}

// ---- commands ----------------------------------------------------------------

// What a thermostat can be asked for side by side. One setpoint or the two of a range
// are the same topic: it has one or the other.
export const SETPOINT = 'setpoint';
export type ClimateTopic = 'mode' | 'fan' | 'preset';

// Has a setpoint arrived? A thermostat that thinks in half degrees Celsius answers 69
// with 68.9, so anything within a step of it counts, once it has moved. Before that
// only the number itself does: from 68.6 to 69 the old value is "close" already.
const arrived = (now: unknown, before: unknown, asked: number, step: number): boolean =>
  typeof now === 'number' &&
  (Math.abs(now - asked) < 0.05 || (now !== before && Math.abs(now - asked) < step));

export const setpointCommand = (temperature: number, step: number = 1): CommandSpec => ({
  domain: 'climate',
  service: 'set_temperature',
  data: { temperature },
  topic: SETPOINT,
  what: `Target ${temperature}\u00b0`,
  value: temperature,
  done: (e, before) => arrived(e.attributes.temperature, before?.attributes.temperature, temperature, step),
  reads: (e) => e.attributes.temperature,
});

export const rangeCommand = (low: number, high: number, step: number = 1): CommandSpec => ({
  domain: 'climate',
  service: 'set_temperature',
  data: { target_temp_low: low, target_temp_high: high },
  topic: SETPOINT,
  what: `Heat to ${low}\u00b0, cool to ${high}\u00b0`,
  value: `${low}/${high}`,
  done: ({ attributes: now }, before) =>
    arrived(now.target_temp_low, before?.attributes.target_temp_low, low, step) &&
    arrived(now.target_temp_high, before?.attributes.target_temp_high, high, step),
  reads: ({ attributes: a }) => `${a.target_temp_low}/${a.target_temp_high}`,
});

// The two ends of a range that was asked for: askedText(command, SETPOINT).
export function askedRange(value: string | undefined): [low?: number, high?: number] {
  const [low, high] = value?.split('/').map(Number) ?? [];
  return [low, high];
}

const NAMES: Record<ClimateTopic, string> = { mode: 'Mode', fan: 'Fan', preset: 'Preset' };
const choose = (topic: ClimateTopic, service: string, attribute: string, value: string): CommandSpec => ({
  domain: 'climate',
  service,
  data: { [attribute]: value },
  topic,
  what: `${NAMES[topic]} ${stateText('climate', value).toLowerCase()}`,
  value,
  done: (e) => (topic === 'mode' ? e.state : e.attributes[attribute]) === value,
});
export const modeCommand = (mode: string) => choose('mode', 'set_hvac_mode', 'hvac_mode', mode);
export const fanModeCommand = (mode: string) => choose('fan', 'set_fan_mode', 'fan_mode', mode);
export const presetCommand = (preset: string) => choose('preset', 'set_preset_mode', 'preset_mode', preset);
