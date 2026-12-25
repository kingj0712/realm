// The event log of the house: which one is newest, which are serious, and where
// one day ends and the one before it begins. Pure; the tile draws it.
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import { DAY_MS, MINUTE_MS, type FeedEvent } from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { formatAge, formatClock, formatDuration, formatSince, formatWhen } from '../../format/time';
import { isoDay } from '../../format/zone';
import { FRAME, INSET_X, roomUnderLead } from '../pane/fit';
import { columnsThatFit } from '../pane/rows';

export const isSerious = (event: FeedEvent): boolean => event.level !== 'info';
export const isOver = (event: FeedEvent): boolean => isSerious(event) && typeof event.until === 'number';
// A notification is none of these: that nobody has dismissed it does not mean that the
// login still fails.
const goesOn = (event: FeedEvent): boolean => isSerious(event) && event.until === null;

// The mark in front of it. Null for what is not serious.
export const glyphOf = (event: FeedEvent): 'alarm' | 'warn' | 'alarm-over' | 'warn-over' | null =>
  event.level === 'info' ? null : isOver(event) ? `${event.level}-over` : event.level;

// How it is with something serious, in pieces, the first one the most important: "Ongoing
// since 4:19 PM", or "Cleared 4:19 PM", "after 3 min". `short` is for half a phone, where
// more has to go beside it. Empty for everything else.
export function stillText(event: FeedEvent, now: number, locale?: FormatLocale, short = false): string[] {
  if (goesOn(event))
    return [`${short ? 'Since' : 'Ongoing since'} ${formatSince(event.at, { locale, now })}`];
  if (!isOver(event)) return [];
  const cleared = `Cleared ${formatSince(event.until, { locale, now })}`;
  // Of one that came back again and again it would be the length of the last time.
  const lasted = event.from == null && event.at != null ? event.until! - event.at : 0;
  return lasted >= MINUTE_MS && !short ? [cleared, `after ${formatDuration(lasted, { locale })}`] : [cleared];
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
  // "1 alarm", "2 warnings", of what is not over. Empty when nothing is serious.
  serious: string;
  // "3 cleared", when all of it is over.
  cleared: string;
}

const LEVEL: Record<FeedEvent['level'], number> = { alarm: 2, warn: 1, info: 0 };
// What goes on comes before what is over, and only then it counts how serious it is.
export const weightOf = (event: FeedEvent): number => LEVEL[event.level] + (goesOn(event) ? 2 : 0);
const recentOnes = (events: readonly FeedEvent[], now: number) =>
  events.filter((e) => e.at != null && now - e.at < DAY_MS);

// The one event a pane shows big: what goes on, then the most serious of the last day, the
// newest of those. It used to be the newest whatever it was, and "Garage door opened" stood
// in 32px over a leak in the last row. After a day it is a log again.
export function leadOf(events: readonly FeedEvent[], now: number): FeedEvent | undefined {
  return recentOnes(events, now).reduce((best, e) => (weightOf(e) > weightOf(best) ? e : best), events[0]);
}

// What the header says about the last day. `shown` is the event that is already the
// hero, mark and all. One alarm is not counted next to itself; two are two.
export function lastDay(events: readonly FeedEvent[], now: number, shown?: FeedEvent): FeedSummary {
  const recent = recentOnes(events, now);
  const isAlone = (all: readonly FeedEvent[]) => all.length === 1 && all[0] === shown;
  const current = recent.filter((e) => isSerious(e) && !isOver(e));
  const say = (level: 'alarm' | 'warn', one: string, more: string): string => {
    const all = current.filter((e) => e.level === level);
    if (all.length === 0 || isAlone(all)) return '';
    return `${all.length} ${all.length === 1 ? one : more}`;
  };
  const over = recent.filter(isOver);
  return {
    events: recent,
    serious: say('alarm', 'alarm', 'alarms') || say('warn', 'warning', 'warnings'),
    cleared: current.length === 0 && over.length > 0 && !isAlone(over) ? `${over.length} cleared` : '',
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
// The narrowest column of lines, and what stands between two (--col-gap-split).
export const FEED_COLUMN_PX = 260;
const COL_GAP_SPLIT = 32;

export function planFeed(box: PaneBox, lines: number, recent: number): string {
  const { cls } = paneSizeFor(box.w, box.h);
  const slim = box.w - 2 * INSET_X < ONE_LINE;
  const plan = (rowPx: number, time: FeedPlan['time'], columns: number, strip: boolean) =>
    `${rowPx}|${time}|${columns}|${strip && recent > 1 ? 1 : 0}`;
  if (cls === 'S' || cls === 'M') return plan(20, slim ? 'none' : 'beside', 1, false);
  if (cls === 'W') return plan(20, 'beside', box.w > 1000 ? 3 : 1, false);
  if (cls === 'L') return plan(lines * 32 <= box.h - FRAME ? 32 : 24, 'beside', 1, true);
  const under = roomUnderLead(box);
  // Beside the sidebar of Home Assistant an XL pane has room for one.
  const columns =
    cls === 'XL' ? Math.min(2, columnsThatFit(box.w - 2 * INSET_X, FEED_COLUMN_PX, COL_GAP_SPLIT)) : 1;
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
