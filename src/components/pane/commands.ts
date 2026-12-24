// The commands panes send, each with the words for the request and the test that
// says the device has done it. Pure: hand one to useCommand().send.
import type { HassEntity } from '../../types';
import type { CommandSpec } from './command';

const domainOf = (entityId: string) => entityId.slice(0, entityId.indexOf('.'));

// These have turn_on and turn_off. Asking for the state you want is safer than
// asking for "the other one": two quick presses, or a wall switch pressed at the
// same moment, still end where the person meant.
const ON_OFF = new Set([
  'switch',
  'light',
  'fan',
  'input_boolean',
  'siren',
  'humidifier',
  'automation',
  'media_player',
]);

export function switchCommand(entityId: string, on: boolean): CommandSpec {
  const domain = domainOf(entityId);
  return {
    domain,
    service: !ON_OFF.has(domain) ? 'toggle' : on ? 'turn_on' : 'turn_off',
    says: on ? 'Turning on' : 'Turning off',
    value: on ? 'on' : 'off',
    // Not === 'on': a media player that is on says playing.
    done: (e) => (e.state !== 'off') === on,
  };
}

// Reported brightness in percent, 0 when off. A light that cannot dim is 100.
export function brightnessOf(entity: HassEntity): number {
  if (entity.state !== 'on') return 0;
  const raw = entity.attributes.brightness;
  return typeof raw === 'number' ? Math.max(1, Math.round((raw / 255) * 100)) : 100;
}

// 0 turns the light off.
export function dimCommand(percent: number): CommandSpec {
  return {
    domain: 'light',
    service: percent > 0 ? 'turn_on' : 'turn_off',
    data: percent > 0 ? { brightness_pct: percent } : undefined,
    value: percent,
    // Lights think in 255 steps (or 100, or 16) and come back a little off.
    done: (e) => (percent > 0 ? Math.abs(brightnessOf(e) - percent) <= 2 : e.state === 'off'),
  };
}

export type CoverAction = 'open' | 'close' | 'stop';

// Done as soon as it moves the right way: from there on the state itself says
// Opening, and that is the device talking.
const COVER: Record<CoverAction, { service: string; says: string; states: readonly string[] }> = {
  open: { service: 'open_cover', says: 'Opening', states: ['opening', 'open'] },
  close: { service: 'close_cover', says: 'Closing', states: ['closing', 'closed'] },
  stop: { service: 'stop_cover', says: 'Stopping', states: ['open', 'closed'] },
};

export function coverCommand(action: CoverAction, entity: HassEntity): CommandSpec {
  const { service, says, states } = COVER[action];
  // Opening something that is already half open changes only its position.
  const from = positionOf(entity);
  return {
    domain: 'cover',
    service,
    says,
    done: (e) => {
      if (e.state !== entity.state) return states.includes(e.state);
      return action !== 'stop' && from != null && positionOf(e) !== from;
    },
  };
}

export function positionOf(entity: HassEntity): number | null {
  const position = entity.attributes.current_position;
  return typeof position === 'number' && Number.isFinite(position) ? Math.round(position) : null;
}

export function coverPositionCommand(position: number): CommandSpec {
  return {
    domain: 'cover',
    service: 'set_cover_position',
    data: { position },
    value: position,
    done: (e) => {
      const now = positionOf(e);
      return now != null && Math.abs(now - position) <= 2;
    },
  };
}

export function lockCommand(lock: boolean): CommandSpec {
  return {
    domain: 'lock',
    service: lock ? 'lock' : 'unlock',
    says: lock ? 'Locking' : 'Unlocking',
    done: (e) =>
      (lock ? ['locking', 'locked'] : ['unlocking', 'unlocked', 'opening', 'open']).includes(e.state),
  };
}
