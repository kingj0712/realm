// Turns a raw Home Assistant state into the word a person would say, plus
// the status that word carries. "on" means Open for a door, Leak for a
// moisture sensor and Unlocked for a lock, and only the device class knows.
//
// Notes to self:
// - Strings are authored in natural case. Uppercase is a CSS decision
//   (text-transform on the class that shows the text), never done here.
// - Read order for stateText(entity): unavailable and unknown first, then the
//   tables in this file, then HA's own formatter (hass.formatEntityState),
//   then a sentence-cased fallback.
// - On a non-English install HA's formatter writes every word. The tables
//   still decide the status, because status does not depend on language.
// - This is for states that are words. A number goes through format/value.ts.
// - Keep every word table in this file so a wording change is one edit.
import type { TileStatus } from '../components/tiles/BaseTile';
import type { HassEntity, HassFormatEntityState } from '../types';

export interface StateText {
  text: string;
  status: TileStatus;
}

// The activity channel: on, running, home, detected. The status is still
// called 'info' today and is due to be renamed 'active'. Change it here once.
const ACTIVE: TileStatus = 'info';

const word = (text: string, status: TileStatus): StateText => ({ text, status });

interface OnOff {
  on: StateText;
  off: StateText;
}

const OPENING: OnOff = { on: word('Open', 'warn'), off: word('Closed', 'ok') };
const HAZARD: OnOff = { on: word('Detected', 'alarm'), off: word('Clear', 'ok') };
const SENSED: OnOff = { on: word('Detected', ACTIVE), off: word('Clear', 'idle') };

// binary_sensor words by device class. The words follow HA's own frontend,
// with two deliberate changes: moisture says Leak (HA says Wet) and tamper
// says Tampered (HA says Tampering detected), both shorter on a small pane.
// Statuses: red only for what needs action now (leak, smoke, gas, CO,
// unsafe). An open door is a warning, not an alarm. Motion and the like are
// activity, never health.
const BINARY_SENSOR: Record<string, OnOff> = {
  battery: { on: word('Low', 'warn'), off: word('Normal', 'ok') },
  battery_charging: { on: word('Charging', ACTIVE), off: word('Not charging', 'idle') },
  carbon_monoxide: HAZARD,
  cold: { on: word('Cold', 'warn'), off: word('Normal', 'ok') },
  connectivity: { on: word('Connected', 'ok'), off: word('Disconnected', 'warn') },
  door: OPENING,
  garage_door: OPENING,
  gas: HAZARD,
  glass_break: HAZARD,
  heat: { on: word('Hot', 'warn'), off: word('Normal', 'ok') },
  light: { on: word('Light detected', ACTIVE), off: word('No light', 'idle') },
  // Inverted on purpose: for a binary_sensor lock, on means UNLOCKED.
  lock: { on: word('Unlocked', 'warn'), off: word('Locked', 'ok') },
  moisture: { on: word('Leak', 'alarm'), off: word('Dry', 'ok') },
  motion: SENSED,
  moving: { on: word('Moving', ACTIVE), off: word('Not moving', 'idle') },
  occupancy: SENSED,
  opening: OPENING,
  plug: { on: word('Plugged in', ACTIVE), off: word('Unplugged', 'idle') },
  power: { on: word('On', ACTIVE), off: word('Off', 'idle') },
  presence: { on: word('Home', ACTIVE), off: word('Away', 'idle') },
  problem: { on: word('Problem', 'warn'), off: word('OK', 'ok') },
  running: { on: word('Running', ACTIVE), off: word('Not running', 'idle') },
  safety: { on: word('Unsafe', 'alarm'), off: word('Safe', 'ok') },
  smoke: HAZARD,
  sound: SENSED,
  tamper: { on: word('Tampered', 'warn'), off: word('Clear', 'ok') },
  update: { on: word('Update available', 'idle'), off: word('Up to date', 'idle') },
  vibration: SENSED,
  window: OPENING,
};

// Plain words for what is wrong, long form and short, for an alarm pane. The short one is
// for a pane where the long one would have to be printed smaller (see StateWord).
export const DETECTED: Record<string, readonly [long: string, short: string]> = {
  smoke: ['Smoke detected', 'Smoke'],
  moisture: ['Leak detected', 'Leak'],
  carbon_monoxide: ['CO detected', 'CO'],
  gas: ['Gas detected', 'Gas'],
  glass_break: ['Glass broken', 'Glass'],
  safety: ['Unsafe', 'Unsafe'],
  tamper: ['Tampered', 'Tamper'],
  cold: ['Too cold', 'Cold'],
  heat: ['Too hot', 'Hot'],
};

// Words follow Home Assistant's own frontend where it has them. clear-night is
// "Clear" because the moon icon already says it is night.
const WEATHER: Record<string, StateText> = {
  'clear-night': word('Clear', 'idle'),
  cloudy: word('Cloudy', 'idle'),
  exceptional: word('Exceptional', 'idle'),
  fog: word('Fog', 'idle'),
  hail: word('Hail', 'idle'),
  lightning: word('Lightning', 'idle'),
  'lightning-rainy': word('Lightning, rainy', 'idle'),
  partlycloudy: word('Partly cloudy', 'idle'),
  pouring: word('Pouring', 'idle'),
  rainy: word('Rainy', 'idle'),
  snowy: word('Snowy', 'idle'),
  'snowy-rainy': word('Snowy, rainy', 'idle'),
  sunny: word('Sunny', 'idle'),
  windy: word('Windy', 'idle'),
  'windy-variant': word('Windy, cloudy', 'idle'),
};

// Only the climate enums the fallback gets wrong need a row. Everything else
// (heat, cool, heating, idle, eco) sentence-cases correctly on its own.
const CLIMATE: Record<string, StateText> = {
  heat_cool: word('Heat/Cool', 'idle'),
  fan_only: word('Fan only', 'idle'),
};

const LOCK: Record<string, StateText> = {
  locked: word('Locked', 'ok'),
  unlocked: word('Unlocked', 'warn'),
  locking: word('Locking', ACTIVE),
  unlocking: word('Unlocking', ACTIVE),
  opening: word('Opening', ACTIVE),
  open: word('Open', 'warn'),
  jammed: word('Jammed', 'alarm'),
};

// Other zones are left to the fallback, which prints the zone name as sent.
const WHEREABOUTS: Record<string, StateText> = {
  home: word('Home', ACTIVE),
  not_home: word('Away', 'idle'),
};

const ALARM_PANEL: Record<string, StateText> = {
  disarmed: word('Disarmed', 'idle'),
  armed_home: word('Armed home', 'ok'),
  armed_away: word('Armed away', 'ok'),
  armed_night: word('Armed night', 'ok'),
  armed_vacation: word('Armed vacation', 'ok'),
  armed_custom_bypass: word('Armed custom bypass', 'ok'),
  arming: word('Arming', ACTIVE),
  disarming: word('Disarming', ACTIVE),
  pending: word('Pending', 'warn'),
  triggered: word('Triggered', 'alarm'),
};

// The words of these are the entity's own states. Only what the fallback gets wrong,
// or what somebody has to go and look at.
const STUCK: Record<string, StateText> = { error: word('Error', 'warn') };

// Home Assistant says "Returning to dock". The word of a pane is sized for the longest it
// can show, so with that one every robot was DOCKED in small type and its pane had no
// room for the Clean button. Seen on a real one only, the demo has the short word.
const VACUUM: Record<string, StateText> = { ...STUCK, returning: word('Returning', 'idle') };

const UPDATE: Record<string, StateText> = {
  on: word('Update available', 'idle'),
  off: word('Up to date', 'idle'),
};

const BY_DOMAIN: Record<string, Record<string, StateText>> = {
  weather: WEATHER,
  climate: CLIMATE,
  lock: LOCK,
  person: WHEREABOUTS,
  device_tracker: WHEREABOUTS,
  // Of people. The other groups say on and off.
  group: WHEREABOUTS,
  alarm_control_panel: ALARM_PANEL,
  vacuum: VACUUM,
  lawn_mower: STUCK,
  update: UPDATE,
};

// Covers that are a way into the house. Open is worth a warning for these
// and is just a position for blinds, shades and awnings.
const BARRIER_COVERS = new Set(['garage', 'door', 'gate', 'window']);

function coverWord(state: string, deviceClass: string | undefined): StateText | undefined {
  const barrier = deviceClass != null && BARRIER_COVERS.has(deviceClass);
  switch (state) {
    case 'open':
      return word('Open', barrier ? 'warn' : 'idle');
    case 'closed':
      return word('Closed', barrier ? 'ok' : 'idle');
    case 'opening':
      return word('Opening', ACTIVE);
    case 'closing':
      return word('Closing', ACTIVE);
    default:
      return undefined;
  }
}

// Own properties only, so a state called 'constructor' or 'toString' never
// finds a property of Object.prototype in a table. Spelled the long way
// because Object.hasOwn is missing on Safari before 15.4 (old wall tablets).
function own<T>(table: Record<string, T> | undefined, key: string | undefined): T | undefined {
  return table && key != null && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

// The tables, and nothing else. undefined means "no table knows this".
function lookup(domain: string, state: string, deviceClass?: string): StateText | undefined {
  if (domain === 'binary_sensor') {
    const pair = own(BINARY_SENSOR, deviceClass);
    if (pair && (state === 'on' || state === 'off')) return pair[state];
  }
  if (domain === 'cover') {
    const cover = coverWord(state, deviceClass);
    if (cover) return cover;
  }
  const byDomain = own(own(BY_DOMAIN, domain), state);
  if (byDomain) return byDomain;
  // Whatever the domain (switch, light, fan, input_boolean, a binary_sensor
  // with no device class): on is activity, off is nothing to report.
  if (state === 'on') return word('On', ACTIVE);
  if (state === 'off') return word('Off', 'idle');
  return undefined;
}

// 'not_home' to 'Not home', 'windy-variant' to 'Windy variant'.
// Used when no table knows the word, so an unknown enum still reads as text
// and not as a variable name. Only the first letter is touched: a preset the
// user named 'Movie Night' keeps its own capitals.
export function sentenceCase(raw: string): string {
  const words = raw.replace(/[_-]+/g, ' ').trim();
  if (!words) return '';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The owner's own word for a state. Many saved panes spell out the usual word in
// capitals (OPEN), from the days when a pane printed what it was given. Set in
// the body face, in a list, that shouts, so the same word is taken as we write
// it. Anything else is theirs, letter for letter.
export function ownWord(own: string | undefined, usual: string): string {
  return own == null || own.toLowerCase() === usual.toLowerCase() ? usual : own;
}

// What to print when no table knows the state. Two things are printed
// exactly as sent, because sentence-casing would damage them:
// - a zone name on a person or tracker: it is the user's own text ("Work",
//   "Lake House", "co-op");
// - anything that starts with a digit: a date, a timestamp, "3:45". Those are
//   values, not enums, and '2026-05-14' must not become '2026 05 14'.
function fallbackText(domain: string, state: string): string {
  if (domain === 'person' || domain === 'device_tracker') return state;
  return /^[-+]?\d/.test(state) ? state : sentenceCase(state);
}

// Device classes where losing the sensor is itself worth a warning: if the
// smoke detector is offline, nobody is watching for smoke.
const SAFETY_CLASSES = new Set([
  'smoke',
  'moisture',
  'gas',
  'carbon_monoxide',
  'glass_break',
  'safety',
  'tamper',
  'problem',
  'door',
  'window',
  'garage_door',
  'opening',
  'lock',
]);

function domainOf(entityId: string): string {
  const dot = entityId.indexOf('.');
  return dot > 0 ? entityId.slice(0, dot) : '';
}

function deviceClassOf(entity: HassEntity): string | undefined {
  const dc = entity.attributes.device_class;
  return typeof dc === 'string' ? dc : undefined;
}

// True for entities that guard something: safety sensors, locks, alarm
// panels and the covers that are doors. An offline one is a warning, where
// any other offline entity is only stale.
export function isSafetyEntity(entity: HassEntity): boolean {
  const domain = domainOf(entity.entity_id);
  const deviceClass = deviceClassOf(entity);
  if (domain === 'lock' || domain === 'alarm_control_panel') return true;
  if (domain === 'cover') return deviceClass != null && BARRIER_COVERS.has(deviceClass);
  return deviceClass != null && SAFETY_CLASSES.has(deviceClass);
}

// Home Assistant has just started and its sensors are still checking in. A detector
// that is silent for longer than this guards nothing, exactly like one that is
// offline.
const CHECK_IN_MS = 10 * 60_000;
// Ms until that is up, for an entity that is unknown. No stamp, no grace.
export const checkInLeft = (entity: HassEntity): number =>
  CHECK_IN_MS - (Date.now() - Date.parse(entity.last_changed)) || 0;
export const isSilentGuard = (entity: HassEntity): boolean =>
  isSafetyEntity(entity) && checkInLeft(entity) <= 0;

export interface StateTextOptions {
  // hass.formatEntityState, when the HA version has it.
  formatEntityState?: HassFormatEntityState;
  // hass.locale.language. Anything that is not English hands the wording to
  // HA's formatter.
  language?: string;
}

// Somebody typed it into a box that shows dots. It does not go on a wall in 32px.
export const isSecret = ({ entity_id: id, attributes }: HassEntity): boolean =>
  /^(input_)?text\./.test(id) && attributes.mode === 'password';

function isEnglishLanguage(language: string | undefined): boolean {
  return language == null || /^en(-|$)/i.test(language);
}

// HA's wording, or undefined when it has nothing better than the raw enum.
// (Before its translations load, HA's formatter just echoes the state back.)
function fromHa(entity: HassEntity, format: HassFormatEntityState | undefined): string | undefined {
  if (!format) return undefined;
  try {
    const text = format(entity);
    return typeof text === 'string' && text.trim() !== '' && text !== entity.state ? text : undefined;
  } catch {
    return undefined;
  }
}

function entityStateText(entity: HassEntity, opts: StateTextOptions): StateText {
  const { state } = entity;
  const domain = domainOf(entity.entity_id);
  const translated = isEnglishLanguage(opts.language) ? undefined : fromHa(entity, opts.formatEntityState);

  // Same words as the MissingState pills, so a list row and a whole pane
  // describe a dead sensor the same way.
  if (state === 'unavailable') {
    return word(translated ?? 'Offline', isSafetyEntity(entity) ? 'warn' : 'stale');
  }
  if (state === 'unknown') return word(translated ?? 'No data', isSilentGuard(entity) ? 'warn' : 'stale');

  // Its state stays on, Update available, until it is over.
  if (domain === 'update' && state === 'on' && entity.attributes.in_progress === true) {
    return word(translated ?? 'Installing', ACTIVE);
  }
  if (isSecret(entity)) return word(state === '' ? 'Empty' : 'Hidden', 'idle');

  const known = lookup(domain, state, deviceClassOf(entity));
  if (known) return translated ? word(translated, known.status) : known;
  return word(translated ?? fromHa(entity, opts.formatEntityState) ?? fallbackText(domain, state), 'idle');
}

// Two ways to call it:
//   stateText(entity, opts)            -> { text, status }, for a pane or a row
//   stateText(domain, state, class?)   -> the word alone, for a bare enum that
//                                         has no entity behind it (one mode in
//                                         a list of hvac_modes, the condition
//                                         of a forecast row)
// The bare form only knows the tables and the sentence-case fallback. It does
// not turn 'unavailable' into Offline: that is a fact about an entity.
export function stateText(entity: HassEntity, opts?: StateTextOptions): StateText;
export function stateText(domain: string, state: string, deviceClass?: string): string;
export function stateText(
  subject: HassEntity | string,
  second?: StateTextOptions | string,
  deviceClass?: string,
): StateText | string {
  if (typeof subject === 'string') {
    const state = typeof second === 'string' ? second : '';
    return lookup(subject, state, deviceClass)?.text ?? fallbackText(subject, state);
  }
  return entityStateText(subject, typeof second === 'object' ? second : {});
}

// The same in a word less, for half a phone, where the whole one would be cut.
const SHORT: Record<string, Record<string, string>> = {
  update: { on: 'Update', off: 'Up to date' },
  alarm_control_panel: {
    triggered: 'Alarm',
    armed_home: 'Armed',
    armed_away: 'Armed',
    armed_night: 'Armed',
    armed_vacation: 'Armed',
    armed_custom_bypass: 'Armed',
  },
};
export const shortText = ({ entity_id: id, state, attributes }: HassEntity): string | undefined =>
  attributes.in_progress === true ? undefined : own(own(SHORT, domainOf(id)), state);

// ---- what happened -------------------------------------------------------

// The word of a state as the verb of a change. A word that is not in here goes behind a
// colon, as it stands on the pane: "Washer: Rinse", "Ann: Work".
const VERBS: Record<string, string> = {
  Open: 'opened',
  Closed: 'closed',
  Locked: 'locked',
  Unlocked: 'unlocked',
  Jammed: 'jammed',
  On: 'turned on',
  Off: 'turned off',
  Disarmed: 'disarmed',
  Triggered: 'triggered',
  Connected: 'connected',
  Disconnected: 'disconnected',
  'Plugged in': 'plugged in',
  Unplugged: 'unplugged',
};

// These have no state of their own. What they report is the moment it happened.
const MOMENTS: Record<string, string> = {
  scene: 'activated',
  button: 'pressed',
  input_button: 'pressed',
  event: 'reported',
};
export const isMoment = (entityId: string): boolean => own(MOMENTS, domainOf(entityId)) != null;

// "Hallway: Detected" does not say what.
const WHAT: Record<string, string> = {
  motion: 'Motion detected',
  occupancy: 'Occupancy detected',
  sound: 'Sound detected',
  vibration: 'Vibration detected',
};
function whatText(text: string, deviceClass: string | undefined): string {
  if (text !== 'Detected' && text !== 'Leak') return text;
  return own(DETECTED, deviceClass)?.[0] ?? own(WHAT, deviceClass) ?? text;
}

const OPENINGS = new Set(['door', 'garage_door', 'window', 'opening', 'lock']);
// A way into the house, for which open or unlocked is a warning while it lasts.
const isWayIn = (entity: HassEntity): boolean => {
  const domain = domainOf(entity.entity_id);
  return domain === 'lock' || domain === 'cover' || OPENINGS.has(deviceClassOf(entity) ?? '');
};

// The entity as it became `entity.state`, for a log: "Front door opened", "Basement water
// leak detected", "Kitchen: Smoke detected". In the words of its pane.
//
// Notes to self: an open door is a warning for as long as it is open, and its pane says
// so. That it was opened this morning is not one. With a warning for every time somebody
// went out, the log was a column of triangles and the one that mattered was lost in it.
export function changeText(entity: HassEntity, name: string, opts: StateTextOptions = {}): StateText {
  const moment = own(MOMENTS, domainOf(entity.entity_id));
  if (moment) return word(`${name} ${moment}`, 'idle');
  const { text, status } = stateText(entity, opts);
  const level = status === 'warn' && isWayIn(entity) ? ACTIVE : status;
  // The verbs are English. Another language has Home Assistant's own word.
  if (!isEnglishLanguage(opts.language)) return word(`${name}: ${text}`, level);
  const verb = own(VERBS, text) ?? (/^Armed\b/.test(text) ? text.toLowerCase() : undefined);
  if (verb) return word(`${name} ${verb}`, level);
  const what = whatText(text, deviceClassOf(entity));
  // A detector is often named after what it looks for: "Basement water leak".
  const [noun, ...rest] = what.split(' ');
  return what !== text && name.toLowerCase().endsWith(noun.toLowerCase())
    ? word(`${name} ${rest.join(' ')}`, level)
    : word(`${name}: ${what}`, level);
}
