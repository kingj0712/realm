import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DAY_MS, HOUR_MS, MINUTE_MS, type StateSegment } from '../../hass/historySeries';
import type { HassEntity } from '../../types';
import {
  endOfRun,
  lastRun,
  planZones,
  readZonePlan,
  waterWord,
  weekStats,
  zoneText,
  type Zone,
} from './irrigation';
import { fitTable, tableOf, type TableCell } from './areaTable';
import { byDay, isDay, lastDay, leadOf, planFeed, readFeedPlan, stillText } from './feed';
import { pickRows } from '../pane/rows';
import { homeStats, lastMove, planPeople, readPeoplePlan, stayedPut, type Person } from './people';
import { planMetrics, readMetricPlan } from './metrics';
import { fitLine } from '../pane/fitLine';
import type { FeedEvent, TodoItem } from '../../hass';
import { dueText, isLate, planTodo, readTodoPlan } from './todo';

// The arithmetic of the list panes. What the panes themselves say is in
// listTiles.test.tsx.
const NOW = new Date(2026, 11, 24, 18, 0).getTime();
const en = { language: 'en', time_format: '24' } as const;
// What happened today is written without its day, so today has to be the 24th. These
// tests passed on that day only.
beforeAll(() => void vi.setSystemTime(NOW));
afterAll(() => void vi.useRealTimers());

// A history from [state, hours] pairs, oldest first, ending now.
function story(...parts: Array<[state: string, hours: number]>): StateSegment[] {
  let start = NOW - parts.reduce((sum, [, h]) => sum + h, 0) * HOUR_MS;
  return parts.map(([state, hours]) => {
    const segment = { state, start, end: start + hours * HOUR_MS };
    start = segment.end;
    return segment;
  });
}

const M = { w: 336, h: 216 };
const T = { w: 336, h: 328 };
const W = { w: 680, h: 104 };
const L = { w: 680, h: 216 };
const XL = { w: 680, h: 328 };

describe('people', () => {
  const person = (name: string, extra: Partial<Person> = {}): Person => ({
    id: name,
    name,
    word: 'Away',
    words: { active: 'Home', rest: 'Away' },
    active: false,
    home: false,
    unknown: false,
    since: NOW - HOUR_MS,
    when: '',
    segments: [],
    ...extra,
  });

  it('adds up the time at home, and how often somebody left', () => {
    const day = story(['home', 10], ['Work', 9], ['not_home', 1], ['home', 4]);
    expect(homeStats(day, en)).toEqual([
      { label: 'Home, 24 h', value: '14', unit: 'h' },
      { label: 'Went out', value: '1', unit: 'time' },
    ]);
  });

  it('rounds a sum, and leaves room in a day for the walk to the shop', () => {
    expect(homeStats(story(['home', 100.98], ['not_home', 67.02]), en, 7)[0]).toMatchObject({
      label: 'Home, 7 d',
      value: '4',
      unit: 'd',
    });
    expect(homeStats(story(['home', 12], ['not_home', 0.3], ['home', 11.7]), en)[0].value).toBe('23');
  });

  it('says nothing about a day it does not know, or one without a move', () => {
    expect(homeStats(story(['home', 3], ['not_home', 2]), en)).toEqual([]);
    expect(homeStats(story(['home', 6], ['unavailable', 12], ['not_home', 6]), en)).toEqual([]);
    expect(homeStats(story(['home', 48]), en)).toEqual([]);
    expect(stayedPut(story(['home', 12], ['not_home', 30]))).toBe(true);
    expect(stayedPut(story(['home', 30], ['not_home', 3]))).toBe(false);
  });

  it('tells the last move like a person would', () => {
    const home = person('Ann', { home: true, word: 'Home', since: NOW - 5 * MINUTE_MS });
    const work = person('Bo', { word: 'Work', since: NOW - 2 * MINUTE_MS });
    expect(lastMove([person('Cy'), home], en)).toBe('Ann came home 17:55');
    expect(lastMove([person('Cy')], en)).toBe('Cy left 17:00');
    expect(lastMove([home, work], en)).toBe('Bo at Work since 17:58');
    // Not today, and in half a phone.
    const late = { since: NOW - 14 * HOUR_MS };
    expect(lastMove([person('Ann', { home: true, word: 'Home', ...late })], en, { short: true })).toBe(
      'Ann came home 14 h ago',
    );
    expect(lastMove([person('Bo', { word: 'Work', ...late })], en, { short: true })).toBe(
      'Bo at Work for 14 h',
    );
    // Nobody knows when.
    expect(lastMove([person('Cy', { since: null })], en)).toBe('');
  });

  it('gives everybody a row before it gives the count a line', () => {
    const plan = (box: { w: number; h: number }, count: number) =>
      readPeoplePlan(planPeople(box, count, true));
    expect(plan(M, 2)).toMatchObject({ look: 'rows', hero: true, context: true, rowPx: 40 });
    expect(plan(M, 3)).toMatchObject({ hero: true, context: false, rowPx: 32 });
    expect(plan(M, 4)).toMatchObject({ hero: false, rowPx: 40 });
    expect(plan(M, 5)).toMatchObject({ hero: false, rowPx: 32 });
    expect(plan(T, 3).strip).toBe('below');
    expect(plan(T, 5).strip).toBe('none');
    expect(plan(XL, 4).strip).toBe('middle');
    expect(plan({ w: 336, h: 104 }, 2).look).toBe('cards');
    expect(plan({ w: 336, h: 104 }, 4).look).toBe('faces');
    expect(plan({ w: 175, h: 104 }, 1).look).toBe('faces');
    expect(plan(W, 3).look).toBe('cards');
    expect(plan(W, 6).look).toBe('rows');
  });
});

describe('irrigation', () => {
  const entity = (
    entity_id: string,
    state: string,
    attributes: Record<string, unknown> = {},
  ): HassEntity => ({
    entity_id,
    state,
    attributes,
    last_changed: new Date(NOW - 5 * MINUTE_MS).toISOString(),
    last_updated: new Date(NOW - 5 * MINUTE_MS).toISOString(),
    context: { id: 'c', user_id: null, parent_id: null },
  });
  const zone = (name: string, extra: Partial<Zone> = {}): Zone => ({
    id: name,
    entityId: `switch.${name}`,
    name,
    word: 'Off',
    words: { active: 'Running', rest: 'Off' },
    active: false,
    unknown: false,
    since: null,
    segments: [],
    end: null,
    ...extra,
  });
  const iso = (ms: number) => new Date(ms).toISOString();

  it('reads the end of a run from a timer, a time or a count of minutes', () => {
    const end = NOW + 12 * MINUTE_MS;
    expect(endOfRun(entity('timer.water', 'active', { finishes_at: iso(end) }), NOW)).toBe(end);
    expect(endOfRun(entity('sensor.done', iso(end)), NOW)).toBe(end);
    // 17 minutes left, reported five minutes ago.
    expect(endOfRun(entity('sensor.left', '17', { unit_of_measurement: 'min' }), NOW)).toBe(end);
  });

  it('does not count down without a reason to', () => {
    expect(endOfRun(null, NOW)).toBeNull();
    expect(endOfRun(entity('timer.water', 'idle', { finishes_at: iso(NOW + HOUR_MS) }), NOW)).toBeNull();
    expect(endOfRun(entity('timer.water', 'active', { finishes_at: iso(NOW - 1) }), NOW)).toBeNull();
    expect(endOfRun(entity('sensor.left', '17'), NOW)).toBeNull();
    expect(endOfRun(entity('sensor.left', 'unavailable'), NOW)).toBeNull();
  });

  it('knows when a zone last ran, and not more than that', () => {
    const now = NOW + 30_000;
    const week = story(['off', 20], ['on', 0.5], ['off', 3]);
    expect(zoneText(zone('a', { segments: week }), now, en)).toBe('Ran 14:30, 30 min');
    expect(zoneText(zone('a', { segments: week }), now, en, true)).toBe('3 h ago');
    // Already on when the history began: nobody knows since when.
    expect(zoneText(zone('a', { segments: story(['on', 1], ['off', 3]) }), now, en)).toBe('Ran until 15:00');
    expect(zoneText(zone('a', { segments: story(['off', 100]) }), now, en)).toBe('');
    expect(zoneText(zone('a', { unknown: true, segments: week }), now, en)).toBe('');
    expect(lastRun(story(['off', 2], ['on', 1]))).toBeNull();
  });

  it('rounds the time left up', () => {
    const running = zone('a', { active: true, end: NOW + 40_000, held: '20 min' });
    expect(zoneText(running, NOW, en)).toBe('1 min left');
    expect(zoneText({ ...running, end: null }, NOW, en)).toBe('For 20 min');
  });

  it('counts only when more than one runs', () => {
    const on = zone('a', { active: true, word: 'Running' });
    expect(waterWord([on, zone('b')]).text).toBe('Running');
    expect(waterWord([on, { ...on, id: 'b' }, zone('c')]).text).toBe('2 running');
    expect(waterWord([zone('a'), zone('b')]).text).toBe('All off');
  });

  it('adds up a week it has seen, and no other', () => {
    const week = story(['off', 100], ['on', 2], ['off', 65], ['on', 1]);
    expect(weekStats([zone('a', { segments: week })], en)).toEqual([
      { label: 'Watered, 7 d', value: '3', unit: 'h' },
      { label: 'Runs, 7 d', value: '2' },
    ]);
    expect(
      weekStats([zone('a', { segments: week }), zone('b', { segments: story(['off', 5]) })], en),
    ).toEqual([]);
  });

  it('never makes a row lower than a finger', () => {
    const plan = (box: { w: number; h: number }, count: number, touch: number) =>
      readZonePlan(planZones(box, count, true, touch));
    expect(plan(M, 4, 32)).toMatchObject({ hero: false, rowPx: 40 });
    expect(plan(M, 3, 32)).toMatchObject({ hero: true, rowPx: 32 });
    for (const box of [M, T, W, L, XL]) {
      for (const count of [1, 2, 4, 7]) expect(plan(box, count, 48).rowPx).toBeGreaterThanOrEqual(48);
    }
    expect(plan(L, 4, 32)).toMatchObject({ rowPx: 32, strip: 'middle', figures: true });
  });
});

describe('to do', () => {
  const task = (due?: string, status: TodoItem['status'] = 'needs_action'): TodoItem => ({
    uid: '1',
    summary: 'Order propane',
    status,
    due,
  });

  it('is late when its day is over, and not before', () => {
    expect(isLate(task('2026-12-24'), NOW)).toBe(false);
    expect(isLate(task('2026-12-23'), NOW)).toBe(true);
    expect(isLate(task('2026-12-24T17:00:00'), NOW)).toBe(true);
    expect(isLate(task('2026-12-20', 'completed'), NOW)).toBe(false);
    expect(isLate(task(), NOW)).toBe(false);
  });

  it('says when in a word', () => {
    expect(dueText(task('2026-12-25'), NOW, en)).toBe('Tomorrow');
    expect(dueText(task('2026-12-22'), NOW, en)).toBe('2 d late');
    expect(dueText(task('2026-12-24T17:00:00'), NOW, en)).toBe('Late');
    // Nobody asks which January.
    expect(dueText(task('2027-01-03'), NOW, en)).toBe('Jan 3');
    expect(dueText(task('2027-12-24'), NOW, en)).toBe('Dec 24, 2027');
    expect(dueText(task(), NOW, en)).toBe('');
    expect(dueText(task('2026-12-20', 'completed'), NOW, en)).toBe('');
  });

  it('never drops an open task for one that is done', () => {
    const plan = (box: { w: number; h: number }, open: number, done: number) =>
      readTodoPlan(planTodo(box, open, done, 32));
    expect(plan(M, 3, 2)).toMatchObject({ hero: true, context: false, done: 'none' });
    expect(plan(M, 5, 1)).toMatchObject({ hero: false, done: 'none' });
    expect(plan(T, 3, 2)).toMatchObject({ hero: true, context: true, done: 'below' });
    expect(plan(XL, 3, 2).done).toBe('beside');
    expect(plan(XL, 9, 4).done).toBe('none');
  });

  it('counts the columns an XL pane really has', () => {
    const plan = (w: number, open: number, done: number) =>
      readTodoPlan(planTodo({ w, h: 328 }, open, done, 32));
    // 1440 with the sidebar of Home Assistant: two columns of four.
    expect(plan(572, 6, 2)).toMatchObject({ rowPx: 40, done: 'below' });
    // A small laptop has one, and five low rows are better than four high ones.
    expect(plan(490, 9, 0)).toMatchObject({ rowPx: 32, done: 'none' });
  });

  it('names as many as fit, whole', () => {
    expect(fitLine(['Trash', 'Lawn'], 200, { more: true })).toBe('Trash, Lawn');
    expect(fitLine(['Take out trash', 'Mow the lawn', 'Order propane'], 150, { more: true })).toBe(
      'Take out trash, +2 more',
    );
    expect(fitLine([], 100, { more: true })).toBe('');
  });
});

describe('notifications', () => {
  const event = (key: string, hoursAgo: number | null, level: FeedEvent['level'] = 'info'): FeedEvent => ({
    key,
    at: hoursAgo == null ? null : NOW - hoursAgo * HOUR_MS,
    level,
    text: key,
  });

  it('puts the day over the events of another day, once', () => {
    const lines = byDay([event('a', 2), event('b', 20), event('c', 22), event('d', 60)], NOW, en);
    expect(lines.map((l) => (isDay(l) ? `[${l.day}]` : l.event.key))).toEqual([
      'a',
      '[Yesterday]',
      'b',
      'c',
      '[Tue]',
      'd',
    ]);
    // Under a headline of yesterday, yesterday goes without saying.
    expect(byDay([event('c', 22)], NOW, en, event('b', 20)).some(isDay)).toBe(false);
  });

  it('makes two columns only where two fit', () => {
    const plan = (w: number) => readFeedPlan(planFeed({ w, h: 328 }, 8, 8));
    expect(plan(680)).toMatchObject({ columns: 2, rowPx: 32 });
    // 1440 with the sidebar of Home Assistant: eight lines under each other, or most of
    // them are left out over an empty half.
    expect(plan(572)).toMatchObject({ columns: 1, rowPx: 24 });
  });

  it('counts the serious ones of the last day, worst first', () => {
    const say = (...events: FeedEvent[]) => lastDay(events, NOW).serious;
    expect(say(event('a', 1, 'warn'), event('b', 2, 'alarm'), event('c', 3, 'warn'))).toBe('1 alarm');
    expect(say(event('a', 1, 'warn'), event('c', 3, 'warn'))).toBe('2 warnings');
    expect(say(event('a', 1), event('b', 25, 'alarm'), event('c', null, 'alarm'))).toBe('');
  });

  // Something serious that goes on, or was over so many hours ago.
  const until = (e: FeedEvent, hoursAgo: number | null): FeedEvent => ({
    ...e,
    until: hoursAgo === null ? null : NOW - hoursAgo * HOUR_MS,
  });

  it('counts what goes on, and says that the rest is over when all of it is', () => {
    const [leak, smoke, co] = [
      event('leak', 3, 'alarm'),
      event('smoke', 2, 'alarm'),
      event('co', 1, 'alarm'),
    ];
    const all = [until(leak, null), until(smoke, 1.9), until(co, 0.5)];
    expect(lastDay(all, NOW)).toMatchObject({ serious: '1 alarm', cleared: '' });
    expect(lastDay(all, NOW, all[0])).toMatchObject({ serious: '', cleared: '' });
    const over = [until(leak, 2.5), ...all.slice(1)];
    expect(lastDay(over, NOW, over[2])).toMatchObject({ serious: '', cleared: '3 cleared' });
    // One that is over is not counted next to itself either.
    expect(lastDay([over[0], event('a', 1)], NOW, over[0])).toMatchObject({ serious: '', cleared: '' });
  });

  it('leads with what goes on, then with the worst, then with the newest', () => {
    const lead = (...events: FeedEvent[]) => leadOf(events, NOW)?.key;
    const over = until(event('smoke', 1, 'alarm'), 0.9);
    expect(lead(over, until(event('leak', 3, 'alarm'), null))).toBe('leak');
    expect(lead(over, until(event('battery', 3, 'warn'), null))).toBe('battery');
    // A notification nobody has dismissed goes on for nobody.
    expect(lead(event('login', 0.5, 'warn'), over)).toBe('smoke');
    expect(lead(event('door', 0.1), over)).toBe('smoke');
    // Nor is it what a short list leaves out.
    const rows = [over, event('a', 2), until(event('leak', 3, 'alarm'), null)];
    expect(pickRows(rows, 1, (e) => Number(e.until === null)).map((e) => e.key)).toEqual(['leak']);
  });

  it('says since when it goes on, or when it was over and how long it took', () => {
    const leak = event('leak', 2, 'alarm');
    expect(stillText(until(leak, null), NOW, en)).toEqual(['Ongoing since 16:00']);
    expect(stillText(until(leak, null), NOW, en, true)).toEqual(['Since 16:00']);
    expect(stillText(until(leak, 1.95), NOW, en)).toEqual(['Cleared 16:03', 'after 3 min']);
    expect(stillText(until(leak, 1.95), NOW, en, true)).toEqual(['Cleared 16:03']);
    // Over before anybody could look, or again and again: no length.
    expect(stillText(until(leak, 1.9999), NOW, en)).toEqual(['Cleared 16:00']);
    expect(stillText({ ...until(leak, 1), from: NOW - 9 * HOUR_MS }, NOW, en)).toEqual(['Cleared 17:00']);
    // A log of somebody's own does not say, and neither do we.
    expect(stillText(leak, NOW, en)).toEqual([]);
    expect(stillText(until(event('door', 2), null), NOW, en)).toEqual([]);
  });
});

describe('rooms', () => {
  const cell = (
    kind: string,
    type: 'value' | 'binary' | 'toggle',
    extra: Partial<TableCell> = {},
  ): TableCell => ({
    cell: { type, entityId: `x.${kind}` },
    kind,
    reading: null,
    unit: '',
    word: 'On',
    active: false,
    unknown: false,
    status: 'idle',
    ...extra,
  });

  it('makes a column of every kind, in the order the rooms have them', () => {
    const table = tableOf([
      { name: 'den', cells: [cell('temperature', 'value'), cell('light', 'toggle')] },
      {
        name: 'loft',
        cells: [cell('temperature', 'value'), cell('motion', 'binary'), cell('light', 'toggle')],
      },
      { name: 'shed', cells: [cell('light', 'toggle'), cell('light', 'toggle')] },
    ]);
    expect(table.columns.map((c) => c.head)).toEqual(['Temp', 'Motion', 'Light', 'Light']);
    expect(table.rows[0].cells.map((c) => c?.kind ?? null)).toEqual(['temperature', null, 'light', null]);
    expect(table.rows[2].cells.map((c) => c?.kind ?? null)).toEqual([null, null, 'light', 'light']);
  });

  it('is a plain list where every row is one switch', () => {
    const table = tableOf([
      { name: 'ceiling', cells: [cell('light', 'toggle')] },
      { name: 'floor lamp on a plug', cells: [cell('switch', 'toggle')] },
    ]);
    expect(table.columns.map((c) => c.head)).toEqual(['']);
    expect(table.rows.map((r) => r.cells.map((c) => c?.kind))).toEqual([['light'], ['switch']]);
  });

  it('puts a cell nobody knows anything about in the first free column of its type', () => {
    const table = tableOf([
      { name: 'attic', cells: [cell('', 'value', { unknown: true })] },
      { name: 'den', cells: [cell('temperature', 'value')] },
    ]);
    expect(table.columns).toHaveLength(1);
    expect(table.rows[0].cells[0]?.unknown).toBe(true);
  });

  it('gives up headings first, then columns, and what is past its limit last', () => {
    const table = tableOf([
      {
        name: 'den',
        cells: [
          cell('temperature', 'value'),
          cell('humidity', 'value', { status: 'warn' }),
          cell('occupancy', 'binary'),
          cell('light', 'toggle'),
        ],
      },
    ]);
    const look = { px: 14, heads: true, words: false, press: true };
    const kept = (room: number) => {
      const fit = fitTable(table, room, look);
      return [fit.heads, ...fit.columns.map((i) => table.columns[i].head)];
    };
    expect(kept(400)).toEqual([true, 'Temp', 'Humidity', 'Presence', 'Light']);
    expect(kept(240)).toEqual([false, 'Temp', 'Humidity', 'Presence', 'Light']);
    expect(kept(180)).toEqual([false, 'Temp', 'Humidity', 'Light']);
    expect(kept(130)).toEqual([false, 'Temp', 'Humidity']);
  });
});

describe('metrics', () => {
  const look = (w: number, h: number, count: number, max?: number) =>
    readMetricPlan(planMetrics({ w, h }, count, max));

  it('is a table, beside each other only where the pane is short and wide', () => {
    expect(look(336, 216, 4)).toEqual({ look: 'rows', rowPx: 40, across: 1 });
    expect(look(680, 104, 4)).toEqual({ look: 'cells', rowPx: 64, across: 4 });
    expect(look(680, 104, 4, 2)).toMatchObject({ look: 'rows', across: 2 });
    expect(look(336, 104, 4)).toMatchObject({ look: 'rows', rowPx: 32, across: 2 });
    expect(look(175, 104, 4)).toMatchObject({ look: 'stats', across: 2 });
  });

  it('gives one or two of them the whole pane', () => {
    expect(look(680, 216, 2)).toMatchObject({ look: 'blocks', across: 2 });
    expect(look(336, 328, 2)).toMatchObject({ look: 'blocks', across: 1 });
    expect(look(336, 216, 2).look).toBe('rows');
  });

  it('takes a second column before the rows get too low for a line', () => {
    expect(look(680, 216, 7)).toEqual({ look: 'rows', rowPx: 40, across: 2 });
    expect(look(680, 328, 7)).toEqual({ look: 'rows', rowPx: 40, across: 1 });
  });
});

// So a week of segments really is one.
it('has a week in it', () => {
  const week = story(['off', 100], ['on', 2], ['off', 65], ['on', 1]);
  expect(week[week.length - 1].end - week[0].start).toBe(7 * DAY_MS);
});
