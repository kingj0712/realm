// What happened in the house: the notifications of Home Assistant, and the states of the
// doors, locks and detectors over the last day. Messages in, lines of a log out. Pure.
//
// Notes to self:
// - The states come from history/stream and not from the logbook, which is where one
//   would look first. After a restart the logbook has "closed" for every contact that was
//   offline for a moment, and does not say that it was: forty doors closed at 5:45. It
//   does not know that a garage was open before the restart and closed after it, and it
//   shows a user what he may not see. The history has every state, the one before the
//   window too, and asks for permission.
// - So nothing here is an event of itself. An event is a known state that differs from
//   the known state before it.
import type { HassEntity, HassEntityRegistryEntry } from '../../types';
import { changeText, isMoment, type StateText, type StateTextOptions } from '../../format/stateText';
import { DAY_MS, MINUTE_MS } from '../historySeries';
import type { Reading } from './shared';

export interface FeedEvent {
  key: string;
  // Epoch ms, null when the entry has no time that can be read.
  at: number | null;
  level: 'info' | 'warn' | 'alarm';
  // One line of plain text.
  text: string;
  // The first time, when this line stands for several.
  from?: number;
  // Of something serious: null while it goes on, or when it was over. Left out where nobody
  // knows, and then it is told as before.
  until?: number | null;
  // A notification: what it says in full, for the window, and by what name to dismiss it.
  notification?: { id: string; title: string; message: string };
}

const MAX_TEXT = 240;

// ---- notifications -------------------------------------------------------

export interface HouseNotification {
  id: string;
  title: string;
  message: string;
  // Epoch ms.
  at: number | null;
}

const timeOf = (raw: unknown): number | null => {
  const at = Date.parse(String(raw ?? ''));
  return Number.isFinite(at) ? at : null;
};

// { type, notifications: { id: {...} } }. The first message is `current` and has them all,
// the others have only what changed.
export function readNotifications(
  message: unknown,
  soFar: readonly HouseNotification[] = [],
): Reading<HouseNotification[]> {
  const { type, notifications } = (message ?? {}) as { type?: unknown; notifications?: unknown };
  if (typeof notifications !== 'object' || notifications === null) return 'failed';
  const named = Object.entries(notifications as Record<string, Record<string, unknown> | null>);
  const others = type === 'current' ? [] : soFar.filter((n) => !named.some(([id]) => id === n.id));
  if (type === 'removed') return { data: others };
  return {
    data: [
      ...others,
      ...named.map(([id, n]) => ({
        id,
        title: plainText(String(n?.title ?? '')),
        message: plainText(String(n?.message ?? '')),
        at: timeOf(n?.created_at),
      })),
    ],
  };
}

const TROUBLE = /\b(fail(ed|ure|s)?|errors?|invalid|problems?)\b/i;

export function notificationEvent({ id, title, message, at }: HouseNotification): FeedEvent {
  // The title says it, and a pane has room for that. "Login attempt failed: Login attempt or
  // request with..." said it twice and lost the end. One word is a name and says nothing:
  // "Laundry: The dryer is done". The window has all of it.
  const isName = /^\S+$/.test(title);
  const line = (title && !(isName && message) ? title : [title, message].filter(Boolean).join(': ')).replace(
    /\s+/g,
    ' ',
  );
  return {
    key: `notification ${id}`,
    at,
    // Home Assistant does not say how serious one is.
    level: TROUBLE.test(title || message) ? 'warn' : 'info',
    text: line.length > MAX_TEXT ? `${line.slice(0, MAX_TEXT).trimEnd()}...` : line || 'Notification',
    notification: { id, title, message },
  };
}

// ---- Markdown to text ----------------------------------------------------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
// A log somebody has put in a message. Nobody reads that on a wall.
const MAX_MESSAGE = 4000;

// A notification is Markdown with HTML in it. Realm shows what it says and not how it
// looks: nothing in it becomes a link, a picture or an element.
// Notes to self: only marks that are marks. sensor.front_door_battery keeps its
// underscores, 5 * 3 * 2 its stars, and "below < 5" is not a tag.
export function plainText(markdown: string): string {
  return (
    markdown
      .slice(0, MAX_MESSAGE)
      .replace(/<!--[^]*?-->|<(script|style)\b[^]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<(https?:[^<>\s]+)>/g, '$1')
      .replace(/<\/?[a-z][^<>]*>/gi, '')
      // Pictures first, one can be the text of a link.
      .replace(/!\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
      .replace(/\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
      // What stands at the beginning of a line: code fences, headings, quotes, rules, bullets.
      .replace(/^[ \t]*(```|~~~).*$/gm, '')
      .replace(/^[ \t]*(#{1,6}[ \t]+|>[ \t]?)/gm, '')
      .replace(/^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/gm, '')
      .replace(/^([ \t]*)[*+][ \t]+/gm, '$1- ')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/(\*\*|__|~~)(?=\S)([^\n]*?\S)\1/g, '$2')
      .replace(/(^|[\s(])([*_])(?=\S)([^*_\n]*?\S)\2(?=$|[\s).,:;!?])/gm, '$1$3')
      .replace(/\\([\\`*_{}[\]()#+.!|<>~-])/g, '$1')
      .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name])
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

// ---- states --------------------------------------------------------------

// What an entity was, and every known state it has had since that is another one.
export interface StateTrack {
  // Empty when nobody knows.
  was: string;
  changes: readonly Change[];
}
type Change = readonly [at: number, state: string];
export type StateLog = Record<string, StateTrack>;

// A contact that flaps has thousands of them. Nobody counts further than this.
const MAX_CHANGES = 400;

// On its way from one state to another: the next one says what happened.
const PASSING = new Set(['opening', 'closing', 'locking', 'unlocking', 'arming', 'disarming', 'pending']);
const PASSES = /^(cover|valve|lock|alarm_control_panel)\./;
const NUMBER = /^[-+]?\d+(\.\d+)?$/;

const says = (entityId: string, state: string): boolean =>
  state !== 'unavailable' &&
  state !== 'unknown' &&
  state.trim() !== '' &&
  !NUMBER.test(state) &&
  !(PASSES.test(entityId) && PASSING.has(state));

const NOBODY_KNOWS: StateTrack = { was: '', changes: [] };

function addTo({ was, changes }: StateTrack, rows: readonly Change[], since: number): StateTrack {
  let last = was;
  // The messages can overlap: what is not in the database yet comes in the second one, and
  // what happens meanwhile comes in between.
  const all = [...changes, ...rows]
    .sort((a, b) => a[0] - b[0])
    .filter(([, state]) => {
      const isNew = state !== last;
      last = state;
      return isNew;
    });
  // A pane on a wall is there for weeks.
  const old = Math.max(all.length - MAX_CHANGES, all.filter(([at]) => at < since).length);
  return old > 0 ? { was: all[old - 1][1], changes: all.slice(old) } : { was, changes: all };
}

// { states: { id: [{ s, lu, lc? }] }, start_time?, end_time? }, times in seconds. The first
// message is the past, the second what the database did not have yet, then every change.
export function readStates(
  message: unknown,
  soFar: StateLog = {},
  now: number = Date.now(),
): Reading<StateLog> {
  const { states, start_time: start } = (message ?? {}) as { states?: unknown; start_time?: unknown };
  if (typeof states !== 'object' || states === null) return 'failed';
  const data = { ...soFar };
  for (const [id, raw] of Object.entries(states)) {
    if (!Array.isArray(raw)) continue;
    const rows = raw.map((row): Change => {
      const { s, lu, lc } = (row ?? {}) as Record<string, unknown>;
      // lc is only there when it is not lu: the state is older than its attributes.
      return [Number(lc ?? lu) * 1000, typeof s === 'string' ? s : ''];
    });
    const known = rows.filter(([at, state]) => Number.isFinite(at) && says(id, state));
    let track = data[id];
    if (!track) {
      // The first row of the past is what it was when the day began. That did not happen.
      const isStart = start !== undefined && known.length > 0 && known[0] === rows[0];
      track = isStart ? { was: known.shift()![1], changes: [] } : NOBODY_KNOWS;
    }
    data[id] = addTo(track, known, now - DAY_MS);
  }
  return { data };
}

// Two changes of one thing closer together than this are one event.
const SPELL_MS = 10 * MINUTE_MS;
const MANY = 99;

interface Line extends FeedEvent {
  at: number;
  // The last thing that has to do with it, also its end.
  last: number;
  times: number;
}

// One entity. What reads best was tried on a garage door that opened thirty times in an
// hour:
// - Sixty lines, opened and closed, push the rest of the house off the pane.
// - "Garage door opened 30 times" says all of it. The time is that of the last one,
//   which is the one somebody wants to know, and the window has the first.
// - The end is no line of its own when it follows soon. A door that was opened at 8:01 is
//   closed again a minute later, and its pane says how it is now. After ten minutes the
//   end is news: the garage was open for the whole afternoon.
// - Something serious knows its end, because nobody asks "was there a leak" but "is there
//   one". A smoke detector that had cleared stood over a leak that was still running, and
//   the two looked the same.
function linesOf(entity: HassEntity, { was, changes }: StateTrack, opts: StateTextOptions): Line[] {
  const name = String(entity.attributes.friendly_name || entity.entity_id);
  const said = new Map<string, StateText>();
  const say = (state: string): StateText => {
    const text = said.get(state) ?? changeText({ ...entity, state }, name, opts);
    said.set(state, text);
    return text;
  };
  const isRest = (state: string) => ['ok', 'idle'].includes(say(state).status);
  const lines = new Map<string, Line>();
  const all: Line[] = [];
  // The line that a return to `base` would end.
  let current: Line | null = null;
  let base = was;
  let before = was;
  // The serious line that says how it is now. Not of something that is offline: what it
  // does there, nobody knows.
  let going: Line | null = null;
  const isThere = entity.state !== 'unavailable' && entity.state !== 'unknown';
  for (const [at, state] of changes) {
    const from = before;
    before = state;
    if (going) going.until = at;
    going = null;
    if (from && isRest(from)) base = from;
    const { text, status } = say(state);
    // It is back after a day, or new here. Nobody knows that the door was opened, only
    // that it is open. An alarm is said all the same.
    if (!from && status !== 'alarm') continue;
    if (current && state === base && at - current.last <= SPELL_MS) {
      current.last = at;
      current = null;
      continue;
    }
    let line = lines.get(text);
    if (line && at - line.last <= SPELL_MS) {
      Object.assign(line, { at, last: at, times: line.times + 1, from: line.from ?? line.at });
      delete line.until;
    } else {
      const level = status === 'alarm' || status === 'warn' ? status : 'info';
      line = { key: `${entity.entity_id} ${at}`, at, last: at, times: 1, level, text };
      lines.set(text, line);
      all.push(line);
    }
    current = isRest(state) ? null : line;
    going = line.level === 'info' ? null : line;
  }
  if (going && isThere) going.until = null;
  return all;
}

// Newest first.
export function stateEvents(
  log: StateLog,
  entities: readonly (HassEntity | null)[],
  opts: StateTextOptions = {},
): FeedEvent[] {
  const lines = entities
    .flatMap((entity) => {
      const track = entity && !isReading(entity) && log[entity.entity_id];
      return track ? linesOf(entity, track, opts).map((line) => ({ ...line, id: entity.entity_id })) : [];
    })
    .sort(newestFirst);
  // A garage door is often there twice, as a cover and as the contact on it.
  const isEcho = ({ id, at, text }: (typeof lines)[number], i: number) => {
    for (let k = i - 1; k >= 0 && lines[k].at - at <= MINUTE_MS; k -= 1) {
      if (lines[k].id !== id && lines[k].text === text) return true;
    }
    return false;
  };
  const isEnglish = /^en(-|$)/i.test(opts.language ?? 'en');
  const count = (times: number) => (times > MANY ? `${MANY}+` : String(times));
  return lines
    .filter((line, i) => !isEcho(line, i))
    .map(({ key, at, level, text, from, until, times }) => ({
      key,
      at,
      level,
      text: times < 2 ? text : isEnglish ? `${text} ${count(times)} times` : `${text} (${count(times)})`,
      // Of more than that the first is not known.
      ...(from !== undefined && times <= MANY && { from }),
      ...(until !== undefined && { until }),
    }));
}

// A number or a date is read, it does not happen.
function isReading({ entity_id: id, attributes }: HassEntity): boolean {
  if (isMoment(id)) return false;
  const { unit_of_measurement: unit, state_class: kind, device_class: deviceClass } = attributes;
  return unit != null || kind != null || deviceClass === 'timestamp' || deviceClass === 'date';
}

// ---- what is watched when nobody has said ---------------------------------

const DETECTORS = new Set(['smoke', 'carbon_monoxide', 'gas', 'moisture', 'safety', 'glass_break']);
const DOORS = new Set(['door', 'garage_door', 'opening']);
const WAYS_IN = new Set(['garage', 'door', 'gate']);
// It is one question to the recorder, however long the list is. The end is for a house that
// has a contact on everything.
const MAX_WATCHED = 120;

// What there is least of comes first, or a house with a leak sensor under every sink has no
// room left for its front door. -1 = not watched.
function rankOf({ entity_id: id, attributes }: HassEntity): number {
  const deviceClass = String(attributes.device_class ?? '');
  if (id.startsWith('alarm_control_panel.')) return 0;
  if (id.startsWith('lock.')) return 1;
  if (id.startsWith('cover.')) return WAYS_IN.has(deviceClass) ? 2 : -1;
  if (!id.startsWith('binary_sensor.')) return -1;
  return DETECTORS.has(deviceClass) ? 3 : DOORS.has(deviceClass) ? 4 : -1;
}

// Detectors, doors, garages and gates, locks, alarm panels. Not what is hidden in Home
// Assistant, nor the diagnostics of a device.
export function watchedIds(
  entities: Iterable<HassEntity>,
  registry: Record<string, HassEntityRegistryEntry> = {},
): string[] {
  const found: { id: string; rank: number }[] = [];
  for (const entity of entities) {
    const rank = rankOf(entity);
    const { hidden, entity_category: category } = registry[entity.entity_id] ?? {};
    if (rank >= 0 && !hidden && !category) found.push({ id: entity.entity_id, rank });
  }
  return found
    .sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1))
    .slice(0, MAX_WATCHED)
    .map(({ id }) => id);
}

// ---- a sensor that has its log in an attribute -----------------------------

// `items` of { time, level, text }: how a template sensor feeds the pane, and how the
// sample does. `until` is optional: null while it goes on, or when it was over. Newest
// first, whatever order they come in.
export function readItems(entity: HassEntity | null, isWanted: (entityId: unknown) => boolean = () => true) {
  const items = entity?.attributes.items;
  if (!Array.isArray(items)) return [];
  return items
    .flatMap((raw, i): FeedEvent[] => {
      const {
        time,
        level,
        text,
        until,
        notification_id: id,
        entity_id: about,
      } = (raw ?? {}) as Record<string, unknown>;
      if (typeof text !== 'string' || !text || !isWanted(about)) return [];
      return [
        {
          key: `${String(time)}|${i}`,
          at: timeOf(time),
          level: level === 'alarm' || level === 'warn' ? level : 'info',
          text,
          ...(until !== undefined && { until: until === null ? null : (timeOf(until) ?? undefined) }),
          ...(typeof id === 'string' && { notification: { id, title: '', message: text } }),
        },
      ];
    })
    .sort(newestFirst);
}

export const newestFirst = (a: FeedEvent, b: FeedEvent): number => (b.at ?? -Infinity) - (a.at ?? -Infinity);
