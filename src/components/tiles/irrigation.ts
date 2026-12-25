// The sprinkler zones of one pane: what runs, for how much longer, and when the
// others last did. Pure; the tile draws it.
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import { DAY_MS, HOUR_MS, MINUTE_MS, type StateSegment } from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { formatAge, formatElapsed, formatSince } from '../../format/time';
import { parseNumber } from '../../format/value';
import type { HassEntity } from '../../types';
import { amountStat, isKnownState, tallyStates, type Stat } from '../pane';
import { FRAME, GROUP_GAP, NUMERAL_PX, TOUCH_FINE, roomUnderLead, columnsAtL, stripsFit } from '../pane/fit';
import { roundSpan } from './people';
import { rollUp, type ListItem, type RollUp } from './statusList';

export const isWatering = (state: string) => state === 'on' || state === 'open' || state === 'opening';

const UNIT_MS: Record<string, number> = { s: 1000, sec: 1000, min: MINUTE_MS, h: HOUR_MS };

// When the run ends, from whatever the controller offers: a timer helper, a
// sensor that holds the time it ends, or one that counts down in minutes. Null
// when it does not say, or when that moment has passed.
export function endOfRun(entity: HassEntity | null, now: number): number | null {
  if (!entity) return null;
  const { state, attributes } = entity;
  let end = NaN;
  const left = parseNumber(state);
  if (entity.entity_id.startsWith('timer.')) {
    if (state === 'active') end = Date.parse(String(attributes.finishes_at ?? ''));
  } else if (left != null) {
    const unit = UNIT_MS[String(attributes.unit_of_measurement ?? '')];
    if (unit && left > 0) end = Date.parse(entity.last_updated) + left * unit;
  } else if (/^\d{4}-\d\d-\d\d[T ]/.test(state)) {
    end = Date.parse(state);
  }
  return Number.isFinite(end) && end > now ? end : null;
}

export interface Zone extends ListItem {
  entityId: string;
  segments: readonly StateSegment[];
  // Epoch ms the run ends, for the one zone the timer can be about.
  end: number | null;
}

export interface Run {
  start: number;
  end: number;
  // It was already going when the history began.
  cut: boolean;
}

// The last time this zone ran and stopped again.
export function lastRun(segments: readonly StateSegment[]): Run | null {
  for (let i = segments.length - 2; i >= 0; i -= 1) {
    const s = segments[i];
    if (isWatering(s.state)) return { start: s.start, end: s.end, cut: i === 0 };
  }
  return null;
}

// The line of a zone: "12 min left", "For 18 min", "Ran 6:10 AM, 25 min". `short`
// is for beside the name, and for a phone pane: "19 min ago". Empty when nobody
// knows when it last ran.
export function zoneText(zone: Zone, now: number, locale?: FormatLocale, short: boolean = false): string {
  if (zone.unknown) return '';
  if (zone.active) {
    if (zone.end != null) return leftText(zone.end, now, locale);
    return zone.held ? `For ${zone.held}` : '';
  }
  const run = lastRun(zone.segments);
  if (!run) return '';
  if (short) return formatAge(run.end, { locale, now });
  if (run.cut) return `Ran until ${formatSince(run.end, { locale })}`;
  return `Ran ${formatSince(run.start, { locale })}, ${formatElapsed(run.end - run.start, { locale })}`;
}

// The answer for all of them. One zone at a time is how sprinklers work, so the
// one that runs needs no count.
export function waterWord(zones: readonly Zone[]): RollUp {
  const roll = rollUp(zones);
  const running = zones.filter((z) => z.active).length;
  const off = zones.some((z) => z.unknown) ? 'Off' : 'All off';
  const text =
    running > 1
      ? `${running} running`
      : running === 1
        ? 'Running'
        : roll.text === 'Offline'
          ? roll.text
          : off;
  const short = running > 1 ? `${running} on` : text === 'All off' ? 'Off' : text;
  return {
    text,
    active: running > 0,
    words: [text, 'Running', off],
    short: { text: short, words: [short, 'Running'] },
  };
}

// Rounded up, like every kitchen timer: with 40 seconds to go it is not 0.
export const leftText = (end: number, now: number, locale?: FormatLocale): string =>
  `${formatElapsed(Math.ceil((end - now) / MINUTE_MS) * MINUTE_MS, { locale })} left`;

// How much of the run is still to come, 0 to 1. Null without both ends of it.
export function shareLeft(zone: Zone, now: number): number | null {
  if (zone.end == null || zone.since == null || zone.end <= zone.since) return null;
  return Math.min(1, Math.max(0, (zone.end - now) / (zone.end - zone.since)));
}

export const WEEK_MS = 7 * DAY_MS;

// "Watered, 7 d: 12 h" and "Runs: 28 times", over all zones. Only when every one
// of them knows its week.
export function weekStats(zones: readonly Zone[], locale?: FormatLocale): Stat[] {
  const each = zones.map((z) => tallyStates(z.segments, isWatering, isKnownState));
  if (each.some((t) => t.knownMs < WEEK_MS * 0.9)) return [];
  const ms = each.reduce((sum, t) => sum + t.activeMs, 0);
  const runs = each.reduce((sum, t) => sum + t.events, 0);
  if (runs === 0) return [];
  return [
    amountStat('Watered, 7 d', formatElapsed(roundSpan(ms), { locale })),
    { label: 'Runs, 7 d', value: String(runs) },
  ];
}

export interface ZonePlan {
  hero: boolean;
  context: boolean;
  // 40 and up has the line under the name, 32 beside it.
  rowPx: number;
  // The last week of every zone: between its name and its switch, or under them.
  strip: 'middle' | 'below' | 'none';
  columns: boolean;
  // Room for the figures of the week.
  figures: boolean;
}

const AXIS = 16;
const FIGURES = GROUP_GAP + 40;
// Name, line and a bar under them.
const TALL_ROW = 56;

// Every row is a switch, so none is lower than a finger or a mouse needs. The
// zones come first, then the word for all of them, then their week.
export function planZones(box: PaneBox, count: number, known: boolean, touch: number): string {
  const history = known && stripsFit(box);
  const { cls, h } = paneSizeFor(box.w, box.h);
  const plan = (
    head: 'full' | 'hero' | 'none',
    rowPx: number,
    block: ZonePlan['strip'] | 'columns' = 'none',
    figures: boolean = false,
  ) => `${head}|${rowPx}|${block}|${figures ? 1 : 0}`;
  const low = Math.max(touch, TOUCH_FINE);
  const high = Math.max(touch, 40);
  if (cls === 'S') return plan('full', 0);
  if (cls === 'W') return plan('full', low, 'columns');
  const body = box.h - FRAME;
  if (cls === 'L') {
    if (history && count * high + AXIS <= body) return plan('full', high, 'middle', true);
    if (history && count * low + AXIS <= body) return plan('full', low, 'middle', true);
    return plan('full', Math.ceil(count / columnsAtL(box)) * high <= body ? high : low, 'columns', known);
  }
  const under = roomUnderLead(box);
  if (cls === 'XL') {
    const lines = count * high + AXIS;
    if (history && lines <= under) return plan('full', high, 'middle', lines + FIGURES <= under);
    return plan('full', Math.ceil(count / 2) * high <= under ? high : low, 'columns');
  }
  const tall = count * TALL_ROW + AXIS;
  if (cls === 'T' && history && tall <= under) {
    return plan('full', TALL_ROW, 'below', tall + FIGURES <= under);
  }
  const bare = body - NUMERAL_PX[h] - GROUP_GAP;
  if (count * high <= under) return plan('full', high);
  if (count * high <= bare) return plan('hero', high);
  if (count * low <= bare) return plan('hero', low);
  return plan('none', count * high <= body ? high : low);
}

export function readZonePlan(text: string): ZonePlan {
  const [head, rowPx, block, figures] = text.split('|');
  return {
    hero: head !== 'none',
    context: head === 'full',
    rowPx: Number(rowPx),
    strip: block === 'middle' || block === 'below' ? block : 'none',
    columns: block === 'columns',
    figures: figures === '1',
  };
}
