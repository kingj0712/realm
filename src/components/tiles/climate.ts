// What a climate entity says, and the commands for it. Pure. The panes are in
// climatePane.tsx.
import { stateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import type { CommandSpec, CommandView } from '../pane/command';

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
    // Live climate entities carry no unit. A bare degree sign is not a guess.
    unit: text(a.unit_of_measurement) || '\u00b0',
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

// The setpoint it is working toward, if it is working at all.
function goalOf({ action, target, range }: Climate): number | null {
  if (action === 'heating' || action === 'preheating') return target ?? range?.low ?? null;
  if (action === 'cooling') return target ?? range?.high ?? null;
  return null;
}

// The line under the room temperature: what it is doing, and how far it still has
// to go. That number is the one a reader would otherwise work out by hand.
// `format` writes a temperature.
export function climateLine(c: Climate, format: (v: number) => string): string {
  if (c.mode === 'off') return 'Off';
  const word = c.action ? actionWord(c.action) : `Set to ${stateText('climate', c.mode).toLowerCase()}`;
  const goal = goalOf(c);
  if (goal == null || c.current == null) return word;
  const gap = Math.abs(goal - c.current);
  const toGo = c.action === 'cooling' ? c.current > goal : c.current < goal;
  return toGo ? `${word}, ${format(gap)}\u00b0 to go` : word;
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

// Everything about a thermostat goes to one entity, so one command is out at a
// time. Its value starts with what it is about ("mode:heat"): that is how each
// control knows whether the request is its own. A single setpoint is sent as the
// plain number, because a device may round that one (CommandTracker.timedOut).
export type ClimateTopic = 'range' | 'mode' | 'fan' | 'preset';
export function askedOf(command: CommandView, topic: ClimateTopic): string | undefined {
  const { value } = command;
  return typeof value === 'string' && value.startsWith(`${topic}:`)
    ? value.slice(topic.length + 1)
    : undefined;
}

export const setpointCommand = (temperature: number): CommandSpec => ({
  domain: 'climate',
  service: 'set_temperature',
  data: { temperature },
  value: temperature,
  done: (e) => e.attributes.temperature === temperature,
});

export const rangeCommand = (low: number, high: number): CommandSpec => ({
  domain: 'climate',
  service: 'set_temperature',
  data: { target_temp_low: low, target_temp_high: high },
  value: `range:${low}/${high}`,
  done: (e) => e.attributes.target_temp_low === low && e.attributes.target_temp_high === high,
});

export const modeCommand = (mode: string): CommandSpec => ({
  domain: 'climate',
  service: 'set_hvac_mode',
  data: { hvac_mode: mode },
  value: `mode:${mode}`,
  done: (e) => e.state === mode,
});

export const fanModeCommand = (mode: string): CommandSpec => ({
  domain: 'climate',
  service: 'set_fan_mode',
  data: { fan_mode: mode },
  value: `fan:${mode}`,
  done: (e) => e.attributes.fan_mode === mode,
});

export const presetCommand = (preset: string): CommandSpec => ({
  domain: 'climate',
  service: 'set_preset_mode',
  data: { preset_mode: preset },
  value: `preset:${preset}`,
  done: (e) => e.attributes.preset_mode === preset,
});
