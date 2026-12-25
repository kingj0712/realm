// What a timer entity says, and the commands for it. Pure.
import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';

// "1:30:00" or "0:05:00" to seconds. Null for anything else.
export function durationSeconds(text: unknown): number | null {
  if (typeof text !== 'string' || !/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(text.trim())) return null;
  return text
    .trim()
    .split(':')
    .reduce((sum, part) => sum * 60 + Number(part), 0);
}

export interface Countdown {
  state: 'active' | 'paused' | 'idle';
  // Seconds left, or for a resting timer what it would run for.
  left: number;
  total: number;
  // When it goes off, epoch ms. Only while it runs.
  ends: number | null;
  // Ran out, and Home Assistant has not said so yet.
  over: boolean;
}

export function readTimer({ state, attributes: a }: HassEntity, now: number): Countdown {
  const total = durationSeconds(a.duration) ?? 0;
  if (state === 'active') {
    const ends = typeof a.finishes_at === 'string' ? Date.parse(a.finishes_at) : NaN;
    const left = Number.isFinite(ends)
      ? Math.max(0, Math.ceil((ends - now) / 1000))
      : (durationSeconds(a.remaining) ?? total);
    return { state, left, total, ends: Number.isFinite(ends) ? ends : null, over: left === 0 };
  }
  if (state === 'paused') {
    return { state, left: durationSeconds(a.remaining) ?? total, total, ends: null, over: false };
  }
  return { state: 'idle', left: total, total, ends: null, over: false };
}

export const RUN = 'run';

const call = (service: string, says: string, state: string): CommandSpec => ({
  domain: 'timer',
  service,
  topic: RUN,
  says,
  value: service,
  done: (e) => e.state === state,
});
export const TIMER_COMMANDS = {
  start: call('start', 'Starting', 'active'),
  pause: call('pause', 'Pausing', 'paused'),
  cancel: call('cancel', 'Canceling', 'idle'),
} as const;
