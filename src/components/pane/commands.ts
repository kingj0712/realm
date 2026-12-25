// The commands panes send, each with the words for the request and the test that
// says the device has done it. Pure: hand one to useCommand().send.
import type { HassEntity } from '../../types';
import { askedText, type CommandSpec, type CommandView } from './command';

const domainOf = (entityId: string) => entityId.slice(0, entityId.indexOf('.'));

// A bit of supported_features. An entity that does not say what it can do is taken
// for one that can do all of it.
export function supports(entity: HassEntity, feature: number): boolean {
  const features = entity.attributes.supported_features;
  return typeof features !== 'number' || (features & feature) !== 0;
}

// ---- on and off ----------------------------------------------------------------

// These have turn_on and turn_off of their own. Asking for the state you want is
// safer than asking for "the other one": two quick presses, or a wall switch
// pressed at the same moment, still end where the person meant.
const ON_OFF = new Set([
  'switch',
  'light',
  'fan',
  'input_boolean',
  'siren',
  'humidifier',
  'automation',
  'media_player',
  'remote',
  'climate',
  'water_heater',
  'script',
]);

// Some of these only do it when their feature bits say so.
const SWITCH_FEATURES: Record<string, readonly [on: number, off: number]> = {
  media_player: [128, 256],
  siren: [1, 2],
  climate: [256, 128],
  water_heater: [8, 8],
};

interface OnOffWords {
  services: readonly [on: string, off: string];
  says: readonly [on: string, off: string];
  states: readonly [on: readonly string[], off: readonly string[]];
}
// On and off by other names. "On" is the state that is worth a look: open, unlocked.
const BY_OTHER_NAMES: Record<string, OnOffWords> = {
  valve: {
    services: ['open_valve', 'close_valve'],
    says: ['Opening', 'Closing'],
    states: [
      ['opening', 'open'],
      ['closing', 'closed'],
    ],
  },
  cover: {
    services: ['open_cover', 'close_cover'],
    says: ['Opening', 'Closing'],
    states: [
      ['opening', 'open'],
      ['closing', 'closed'],
    ],
  },
  lock: {
    services: ['unlock', 'lock'],
    says: ['Unlocking', 'Locking'],
    states: [
      ['unlocking', 'unlocked', 'opening', 'open'],
      ['locking', 'locked'],
    ],
  },
};

export const POWER = 'power';

// Does it ask for a code? A lock can have one saved in Home Assistant and still says
// so, which is why the question may be answered with nothing.
export const needsCode = (entity: HassEntity): boolean => {
  const { code_format: format } = entity.attributes;
  return typeof format === 'string' && format !== '';
};

// Can it be switched to this side at all? A sensor or a person cannot, and turning
// one "on" is an error message or, worse, nothing.
export function canSwitch(entity: HassEntity, on: boolean): boolean {
  const domain = domainOf(entity.entity_id);
  // Somebody has to type it, and a switch in a table has no place for that.
  if (domain === 'lock') return !needsCode(entity);
  // Home Assistant's groups are of anything. One of lights is on or off.
  if (domain === 'group') return entity.state === 'on' || entity.state === 'off';
  if (domain in BY_OTHER_NAMES) return supports(entity, on ? FEATURE.open : FEATURE.close);
  const features = SWITCH_FEATURES[domain];
  return ON_OFF.has(domain) && (!features || supports(entity, features[on ? 0 : 1]));
}

// Is it on? For a lock and a valve that is unlocked and open, and jammed counts as well:
// it is not locked. Everything else is on unless it says off, a player says playing.
export function isOn({ entity_id: id, state }: HassEntity): boolean {
  const other = BY_OTHER_NAMES[domainOf(id)];
  return other ? !other.states[1].includes(state) : state !== 'off';
}
// The states it goes between, for their words: unlocked and locked.
export function switchStates(entityId: string): readonly [on: string, off: string] {
  const other = BY_OTHER_NAMES[domainOf(entityId)];
  return other ? [other.states[0][1], other.states[1][1]] : ['on', 'off'];
}

export function switchCommand(entityId: string, on: boolean): CommandSpec {
  const domain = domainOf(entityId);
  // Something that is switched off will not report a level or a color any more.
  const base = { topic: POWER, value: on ? 'on' : 'off', replaces: on ? undefined : ('all' as const) };
  const at = on ? 0 : 1;
  const other = BY_OTHER_NAMES[domain];
  if (other) {
    const { services, says, states } = other;
    return {
      ...base,
      domain,
      service: services[at],
      says: says[at],
      done: (e) => states[at].includes(e.state),
    };
  }
  return {
    ...base,
    // A group has neither: Home Assistant's own pair passes it on to the members.
    domain: ON_OFF.has(domain) ? domain : 'homeassistant',
    service: on ? 'turn_on' : 'turn_off',
    says: on ? 'Turning on' : 'Turning off',
    // Not === 'on': a media player that is on says playing. A short script is over before
    // anybody sees it run.
    done: domain === 'script' && on ? undefined : (e) => (e.state !== 'off') === on,
  };
}

// On or off once everything that is out has been done. A second press while the
// first is out goes back on it.
export function wantsOn(command: CommandView, on: boolean): boolean {
  const asked = askedText(command, POWER);
  return asked == null ? on : asked === 'on';
}

// ---- a light -------------------------------------------------------------------

export const LEVEL = 'level';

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
    topic: LEVEL,
    what: percent > 0 ? `Brightness ${percent}%` : 'Turning off',
    // Dimming switches it on by itself.
    replaces: percent > 0 ? [POWER] : 'all',
    value: percent,
    // Lights think in 255 steps (or 100, or 16) and come back a little off.
    done: (e) => (percent > 0 ? Math.abs(brightnessOf(e) - percent) <= 2 : e.state === 'off'),
    reads: brightnessOf,
  };
}

// ---- a cover, or a valve -------------------------------------------------------

// CoverEntityFeature. ValveEntityFeature has the same first four.
const FEATURE = {
  open: 1,
  close: 2,
  position: 4,
  stop: 8,
  openTilt: 16,
  closeTilt: 32,
  stopTilt: 64,
  tilt: 128,
} as const;

export type CoverAction = 'open' | 'close' | 'stop';
export const COVER_ACTIONS: readonly CoverAction[] = ['open', 'stop', 'close'];

export const MOVE = 'move';
export const TILT = 'tilt';

const percentOf = (raw: unknown): number | null =>
  typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : null;
export const positionOf = (entity: HassEntity) => percentOf(entity.attributes.current_position);
export const tiltOf = (entity: HassEntity) => percentOf(entity.attributes.current_tilt_position);

export const takesPosition = (entity: HassEntity) =>
  positionOf(entity) != null && supports(entity, FEATURE.position);
export const takesTilt = (entity: HassEntity) => tiltOf(entity) != null && supports(entity, FEATURE.tilt);

// Slats that turn and nothing that goes up or down. Home Assistant refuses
// open_cover for it, the buttons have to be about the slats.
export const isTiltOnly = (entity: HassEntity): boolean =>
  !supports(entity, FEATURE.open | FEATURE.close | FEATURE.stop) &&
  supports(entity, FEATURE.openTilt | FEATURE.closeTilt | FEATURE.stopTilt);

// Where its slats are open, and where they are shut. 100 and 0 for most. One that turns
// both ways is open in the middle and shut at either end, and Home Assistant says so.
function slatsOf({ attributes: a }: HassEntity): { open: number; shut: readonly number[] } {
  const open = percentOf(a.open_tilt_position) ?? 100;
  const ends = Array.isArray(a.closed_tilt_positions) ? a.closed_tilt_positions : [];
  const shut = ends.map(percentOf).filter((end): end is number => end != null && end !== open);
  return { open, shut: shut.length > 0 ? shut : [open === 0 ? 100 : 0] };
}
// How far open they stand at this tilt, in percent. "100% open" was said of a blind that
// is as shut at 100 as it is at 0.
export function slatsOpen(entity: HassEntity, tilt: number = tiltOf(entity) ?? 0): number {
  const { open, shut } = slatsOf(entity);
  // Turned past open on the side that never shuts, they close at the same rate.
  const end = shut.find((s) => s < open === tilt < open) ?? shut[0];
  return Math.max(0, Math.round(100 * (1 - Math.abs(tilt - open) / Math.abs(end - open))));
}

const isMoving = ({ state }: HassEntity) => state === 'opening' || state === 'closing';

// Can it do this at all?
export function coverCan(entity: HassEntity, action: CoverAction): boolean {
  return supports(entity, isTiltOnly(entity) ? FEATURE[`${action}Tilt`] : FEATURE[action]);
}

// Does it stand where this would take it? False when it does not say where it stands.
function isThere(entity: HassEntity, action: 'open' | 'close'): boolean {
  if (!isTiltOnly(entity)) return positionOf(entity) === (action === 'open' ? 100 : 0);
  const tilt = tiltOf(entity);
  const { open, shut } = slatsOf(entity);
  return tilt != null && (action === 'open' ? tilt === open : shut.includes(tilt));
}

// Would pressing it do nothing? The rules of Home Assistant's own cover card:
// - Only a position proves that it is all the way open. Without one, open may be
//   half open: it is what a cover says when it is not closed.
// - One whose state is a guess (assumed_state, most radio shades) is never sure.
// - Stop is never idle. Many covers do not say that they are moving, and that is
//   when somebody wants to stop one.
export function coverIdle(entity: HassEntity, action: CoverAction): boolean {
  if (action === 'stop' || entity.attributes.assumed_state === true) return false;
  if (isTiltOnly(entity)) return isThere(entity, action);
  if (action === 'open') return isThere(entity, action) || entity.state === 'opening';
  return (
    entity.state === 'closing' ||
    (positionOf(entity) == null ? entity.state === 'closed' : isThere(entity, action))
  );
}

// Done as soon as it moves the right way: from there on the state itself says
// Opening, and that is the device talking.
const COVER: Record<CoverAction, { says: string; states: readonly string[] }> = {
  open: { says: 'Opening', states: ['opening', 'open'] },
  close: { says: 'Closing', states: ['closing', 'closed'] },
  stop: { says: 'Stopping', states: ['open', 'closed'] },
};

export function coverCommand(action: CoverAction, entity: HassEntity): CommandSpec {
  const domain = domainOf(entity.entity_id) || 'cover';
  const { says, states } = COVER[action];
  const tilts = isTiltOnly(entity);
  // Opening something that is already half open changes only its position.
  const read = tilts ? tiltOf : positionOf;
  const from = read(entity);
  // Is there anything it could report? Not when it stands still as far as anybody
  // knows, nor when it says open already and has no position. Waiting for a change
  // there ended in "No response" from a blind that had done it.
  const tells =
    action === 'stop'
      ? isMoving(entity)
      : from != null
        ? !isThere(entity, action) || isMoving(entity)
        : !tilts && entity.state !== (action === 'open' ? 'open' : 'closed');
  return {
    domain,
    service: `${action}_${domain}${tilts ? '_tilt' : ''}`,
    topic: tilts ? TILT : MOVE,
    says,
    value: action,
    done: tells
      ? (e) => {
          // Slats that stop say so with the state and nothing else.
          if ((!tilts || action === 'stop') && e.state !== entity.state) return states.includes(e.state);
          return action !== 'stop' && from != null && read(e) !== from;
        }
      : undefined,
  };
}

export function coverPositionCommand(position: number): CommandSpec {
  return {
    domain: 'cover',
    service: 'set_cover_position',
    data: { position },
    topic: MOVE,
    what: `Position ${position}%`,
    value: position,
    done: (e) => {
      const now = positionOf(e);
      return now != null && Math.abs(now - position) <= 2;
    },
    reads: positionOf,
  };
}

export const tiltCommand = (tilt: number, entity: HassEntity): CommandSpec => ({
  domain: 'cover',
  service: 'set_cover_tilt_position',
  data: { tilt_position: tilt },
  topic: TILT,
  what: `Slats ${slatsOpen(entity, tilt)}% open`,
  value: tilt,
  done: (e) => {
    const now = tiltOf(e);
    return now != null && Math.abs(now - tilt) <= 2;
  },
  reads: tiltOf,
});

// ---- a lock --------------------------------------------------------------------

export const LOCK = 'lock';

// `code` for a lock that asks for one (needsCode).
export function lockCommand(lock: boolean, code?: string): CommandSpec {
  return {
    domain: 'lock',
    service: lock ? 'lock' : 'unlock',
    data: code ? { code } : undefined,
    topic: LOCK,
    says: lock ? 'Locking' : 'Unlocking',
    value: lock ? 'lock' : 'unlock',
    // A wrong code is just as wrong the second time.
    retry: !code,
    done: (e) => BY_OTHER_NAMES.lock.states[lock ? 1 : 0].includes(e.state),
  };
}
