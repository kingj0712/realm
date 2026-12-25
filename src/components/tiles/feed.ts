// The event log of the house: which one is newest, which are serious, and where
// one day ends and the one before it begins. Pure; the tile draws it.
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import { DAY_MS } from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { formatAge, formatClock, formatWhen } from '../../format/time';
import { isoDay } from '../../format/zone';
import type { HassEntity } from '../../types';
import { FRAME, INSET_X, roomUnderLead } from '../pane/fit';

export interface FeedEvent {
  key: string;
  // Epoch ms, null when the entry has no time that can be read.
  at: number | null;
  level: 'info' | 'warn' | 'alarm';
  text: string;
}

// Newest first, whatever order they come in.
export function readFeed(entity: HassEntity | null): FeedEvent[] {
  const items = entity?.attributes.items;
  if (!Array.isArray(items)) return [];
  return items
    .flatMap((raw, i): FeedEvent[] => {
      const { time, level, text } = (raw ?? {}) as Record<string, unknown>;
      if (typeof text !== 'string' || !text) return [];
      const at = Date.parse(String(time ?? ''));
      return [
        {
          key: `${String(time)}|${i}`,
          at: Number.isFinite(at) ? at : null,
          level: level === 'alarm' || level === 'warn' ? level : 'info',
          text,
        },
      ];
    })
    .sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity));
}

// "12 min ago" for a day, then the day it was.
export function whenText(event: FeedEvent, now: number, locale?: FormatLocale): string {
  if (event.at == null) return '';
  return now - event.at < DAY_MS
    ? formatAge(event.at, { locale, now })
    : formatWhen(event.at, { locale, now });
}

export const clockText = (event: FeedEvent, locale?: FormatLocale): string =>
  event.at == null ? '' : formatClock(event.at, { locale });

// A line of the log: an event, or the name of the day the next ones belong to.
export type FeedLine = { key: string; day: string } | { key: string; event: FeedEvent };
export const isDay = (line: FeedLine): line is { key: string; day: string } => 'day' in line;

// The events with a heading wherever the day changes. `after` is the event the
// list follows: the one that is the hero already says which day it was.
export function byDay(
  events: readonly FeedEvent[],
  now: number,
  locale?: FormatLocale,
  after?: FeedEvent,
): FeedLine[] {
  const dayOf = (ms: number) => isoDay(ms, locale);
  let current = after ? (after.at == null ? '' : dayOf(after.at)) : dayOf(now);
  return events.flatMap((event): FeedLine[] => {
    const day = event.at == null ? current : dayOf(event.at);
    const line = { key: event.key, event };
    if (day === current) return [line];
    current = day;
    return [{ key: day, day: formatWhen(day, { locale, now }) }, line];
  });
}

export interface FeedSummary {
  // In the last 24 hours.
  events: FeedEvent[];
  // "1 alarm", "2 warnings". Empty when nothing was serious.
  serious: string;
}

const RANK: Record<FeedEvent['level'], number> = { alarm: 2, warn: 1, info: 0 };
const recentOnes = (events: readonly FeedEvent[], now: number) =>
  events.filter((e) => e.at != null && now - e.at < DAY_MS);

// The one event a pane shows big: the most serious of the last day, the newest of those.
// It used to be the newest whatever it was, and "Garage door opened" stood in 32px over
// a leak in the last row. After a day it is a log again.
export function leadOf(events: readonly FeedEvent[], now: number): FeedEvent | undefined {
  return recentOnes(events, now).reduce(
    (best, e) => (RANK[e.level] > RANK[best.level] ? e : best),
    events[0],
  );
}

// What the header says about the last day. `shown` is the event that is already the
// hero, mark and all. One alarm is not counted next to itself; two are two.
export function lastDay(events: readonly FeedEvent[], now: number, shown?: FeedEvent): FeedSummary {
  const recent = recentOnes(events, now);
  const say = (level: 'alarm' | 'warn', one: string, more: string): string => {
    const all = recent.filter((e) => e.level === level);
    if (all.length === 0 || (all.length === 1 && all[0] === shown)) return '';
    return `${all.length} ${all.length === 1 ? one : more}`;
  };
  return {
    events: recent,
    serious: say('alarm', 'alarm', 'alarms') || say('warn', 'warning', 'warnings'),
  };
}

export interface FeedPlan {
  rowPx: number;
  // Where the time of a line goes: in front of the sentence, over it where they do
  // not fit beside each other, or nowhere in a pane too low for that as well.
  time: 'beside' | 'over' | 'none';
  columns: number;
  // The last day as a strip with a tick for every event.
  strip: boolean;
}

// Px a time and a sentence need beside each other (spec 4.8).
const ONE_LINE = 280;
export const STRIP_PX = 28 + 16;

export function planFeed(box: PaneBox, lines: number, recent: number): string {
  const { cls } = paneSizeFor(box.w, box.h);
  const slim = box.w - 2 * INSET_X < ONE_LINE;
  const plan = (rowPx: number, time: FeedPlan['time'], columns: number, strip: boolean) =>
    `${rowPx}|${time}|${columns}|${strip && recent > 1 ? 1 : 0}`;
  if (cls === 'S' || cls === 'M') return plan(20, slim ? 'none' : 'beside', 1, false);
  if (cls === 'W') return plan(20, 'beside', box.w > 1000 ? 3 : 1, false);
  if (cls === 'L') return plan(lines * 32 <= box.h - FRAME ? 32 : 24, 'beside', 1, true);
  const under = roomUnderLead(box);
  const columns = cls === 'XL' ? 2 : 1;
  const down = Math.ceil(lines / columns);
  const low = slim ? 40 : 24;
  const strip = down * low <= under - STRIP_PX;
  const room = strip && recent > 1 ? under - STRIP_PX : under;
  return plan(slim ? 40 : down * 32 <= room ? 32 : 24, slim ? 'over' : 'beside', columns, strip);
}

export function readFeedPlan(text: string): FeedPlan {
  const [rowPx, time, columns, strip] = text.split('|');
  return {
    rowPx: Number(rowPx),
    time: time as FeedPlan['time'],
    columns: Number(columns),
    strip: strip === '1',
  };
}
