// What a fan entity says, and the commands for it. Pure. A ceiling fan and an air
// purifier are both one.
import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// Its speed in percent, 0 when it is off. A fan with no speeds is 100.
export function fanSpeedOf(entity: HassEntity): number {
  if (entity.state === 'off') return 0;
  return Math.round(num(entity.attributes.percentage) ?? 100);
}

// A three speed fan reports 33.33. Whole numbers are close enough: the integration
// rounds what it is sent to its own steps.
export const fanStep = (entity: HassEntity): number =>
  Math.max(1, Math.round(num(entity.attributes.percentage_step) ?? 1));

// 0 turns it off.
export const fanSpeedCommand = (percentage: number): CommandSpec => ({
  domain: 'fan',
  service: percentage > 0 ? 'set_percentage' : 'turn_off',
  data: percentage > 0 ? { percentage } : undefined,
  value: percentage,
  done: (e) => (percentage > 0 ? Math.abs(fanSpeedOf(e) - percentage) <= 2 : e.state === 'off'),
});

export const fanPresetCommand = (preset: string): CommandSpec => ({
  domain: 'fan',
  service: 'set_preset_mode',
  data: { preset_mode: preset },
  value: `preset:${preset}`,
  done: (e) => e.attributes.preset_mode === preset,
});

export const directionCommand = (direction: string): CommandSpec => ({
  domain: 'fan',
  service: 'set_direction',
  data: { direction },
  value: `direction:${direction}`,
  done: (e) => e.attributes.direction === direction,
});

// Seconds per turn of the glyph in its lamp: 6 when it barely turns, 2 flat out
// (spec 8.4: speed says how much, and nothing loops faster than 2s).
export const turnSeconds = (speed: number): number => 6 - (Math.min(100, Math.max(0, speed)) / 100) * 4;
