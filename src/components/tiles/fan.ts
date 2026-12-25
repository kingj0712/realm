// What a fan entity says, and the commands for it. Pure. A ceiling fan and an air
// purifier are both one.
import { sentenceCase } from '../../format/stateText';
import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';
import { POWER } from '../pane/commands';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const SET_SPEED = 1; // FanEntityFeature

// Has it speeds to choose from? Asked of its features and not of `percentage`: that
// one is null while a preset runs the fan, and the slider went away with it.
export function hasSpeeds({ attributes: a }: HassEntity): boolean {
  return typeof a.supported_features === 'number'
    ? (a.supported_features & SET_SPEED) !== 0
    : num(a.percentage) != null;
}

// Its speed in percent, 0 when it is off. A fan with no speeds is 100. Null when it
// runs and nobody knows how fast: a preset decides.
export function fanSpeedOf(entity: HassEntity): number | null {
  if (entity.state === 'off') return 0;
  const speed = num(entity.attributes.percentage);
  return speed != null ? Math.round(speed) : hasSpeeds(entity) ? null : 100;
}

// ---- its own steps ---------------------------------------------------------------

// How many speeds it has. Home Assistant sends the size of one as a fraction: 16.67
// for six of them.
export const speedsOf = (entity: HassEntity): number =>
  Math.max(1, Math.round(100 / (num(entity.attributes.percentage_step) || 1)));

// Speed k of n in percent, rounded DOWN, the number Home Assistant itself reports for
// it. An integration turns a percentage back into a speed by rounding up, so one
// percent too many is the next speed: with 17 for the first of six, sent from a step
// that was rounded to whole numbers, the lowest speed could not be chosen at all.
export const percentOfSpeed = (k: number, n: number): number => Math.floor((k * 100) / n);
export const speedOfPercent = (percent: number, n: number): number =>
  Math.min(n, Math.max(0, Math.ceil((percent * n) / 100)));

// ---- commands --------------------------------------------------------------------

// A speed (a number) and a preset (its name) take each other's place.
export const SPEED = 'speed';

// 0 turns it off.
export const fanSpeedCommand = (percentage: number): CommandSpec => ({
  domain: 'fan',
  service: percentage > 0 ? 'set_percentage' : 'turn_off',
  data: percentage > 0 ? { percentage } : undefined,
  topic: SPEED,
  what: percentage > 0 ? `Speed ${percentage}%` : 'Turning off',
  replaces: percentage > 0 ? [POWER] : 'all',
  value: percentage,
  done: (e) => {
    const speed = fanSpeedOf(e);
    return percentage > 0 ? speed != null && Math.abs(speed - percentage) <= 2 : e.state === 'off';
  },
  reads: fanSpeedOf,
});

export const fanPresetCommand = (preset: string): CommandSpec => ({
  domain: 'fan',
  service: 'set_preset_mode',
  data: { preset_mode: preset },
  topic: SPEED,
  what: `Preset ${sentenceCase(preset).toLowerCase()}`,
  replaces: [POWER],
  value: preset,
  done: (e) => e.attributes.preset_mode === preset,
});

export const DIRECTION = 'direction';

export const directionCommand = (direction: string): CommandSpec => ({
  domain: 'fan',
  service: 'set_direction',
  data: { direction },
  topic: DIRECTION,
  what: `Direction ${direction}`,
  value: direction,
  done: (e) => e.attributes.direction === direction,
});

// Seconds per turn of the glyph in its lamp: 6 when it barely turns, 2 flat out
// (spec 8.4: speed says how much, and nothing loops faster than 2s). Halfway when
// nobody knows.
export const turnSeconds = (speed: number | null): number =>
  6 - (Math.min(100, Math.max(0, speed ?? 50)) / 100) * 4;
