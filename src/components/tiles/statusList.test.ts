import { describe, expect, it } from 'vitest';
import { agesFit, planList, readPlan, rollUp, whichOnes, type ListItem } from './statusList';

const item = (name: string, active: boolean, extra: Partial<ListItem> = {}): ListItem => ({
  id: name,
  name,
  word: active ? 'Open' : 'Closed',
  words: { active: 'Open', rest: 'Closed' },
  active,
  unknown: false,
  since: null,
  held: '4 min',
  ...extra,
});
const gone = (name: string) => item(name, false, { unknown: true, word: 'Offline', held: undefined });

describe('rollUp', () => {
  const say = (...items: ListItem[]) => rollUp(items).text;

  it('does not call samples offline', () => {
    const sample = { word: 'Demo', unknown: true };
    expect(say({ ...item('a', false), ...sample }, { ...item('b', false), ...sample })).toBe('Sample data');
    expect(
      say({ ...item('a', false), ...sample }, { ...item('b', false), word: 'Offline', unknown: true }),
    ).toBe('Offline');
  });

  it('counts what is a thing', () => {
    const leak = { word: 'Leak', words: { active: 'Leak', rest: 'Dry' } };
    const [one, two] = ['a', 'b'].map((name) => ({ ...item(name, true), ...leak }));
    expect(say(one, item('c', false))).toBe('1 leak');
    expect(say(one, two, { ...item('c', false), ...leak })).toBe('2 leaks');
    expect(say(one, two)).toBe('2 leaks');
  });

  it('answers the question the list is there for', () => {
    expect(say(item('a', true), item('b', false), item('c', true))).toBe('2 open');
    expect(say(item('a', false), item('b', false))).toBe('All closed');
    expect(say(item('a', true), item('b', true))).toBe('All open');
    expect(say(item('a', true))).toBe('Open');
  });

  it('does not vouch for a door it cannot see', () => {
    expect(say(item('a', false), item('b', false), gone('c'))).toBe('2 closed');
    expect(say(gone('a'), gone('b'))).toBe('Offline');
  });

  it('finds a word for a list of different things', () => {
    const lock = item('lock', true, { word: 'Unlocked', words: { active: 'Unlocked', rest: 'Locked' } });
    expect(say(item('a', true), lock, item('b', false))).toBe('2 active');
    expect(say(item('a', false), { ...lock, active: false, word: 'Locked' })).toBe('All clear');
    // Only the open ones have to agree on the word.
    expect(say(item('a', true), { ...lock, active: false, word: 'Locked' })).toBe('1 open');
  });

  it('has a short form without the "all" for a phone pane', () => {
    expect(rollUp([item('a', false), item('b', false)]).short.text).toBe('Closed');
    // A count of one gives way to a long word, never to a short one.
    const jammed = item('lock', true, { words: { active: 'Jammed', rest: 'Locked' } });
    expect(rollUp([jammed, item('b', false)]).short.text).toBe('Jammed');
    expect(rollUp([item('a', true), item('b', false)]).short.text).toBe('1 open');
    const unlocked = item('x', true, { words: { active: 'Unlocked', rest: 'Locked' } });
    expect(rollUp([unlocked, unlocked, item('b', false)]).short.text).toBe('Unlocked');
    const running = item('x', true, { words: { active: 'Running', rest: 'Off' } });
    expect(rollUp([running, running, item('b', false)]).short.text).toBe('2 running');
  });
});

describe('whichOnes', () => {
  const items = [
    item('Front', true),
    item('Back', false),
    item('Patio', true, { held: '35 min' }),
    gone('Shed'),
  ];

  it('names the open ones and the silent ones', () => {
    expect(whichOnes(items, 400)).toBe('Front 4 min, Patio 35 min, Shed offline');
  });

  it('prints whole names and counts the rest', () => {
    expect(whichOnes(items, 130)).toBe('Front 4 min, +2 more');
    expect(whichOnes([item('Back', false)], 300)).toBe('');
  });
});

describe('planList', () => {
  const plan = (w: number, h: number, count: number, history = true) =>
    readPlan(planList({ w, h }, count, history));

  it('keeps the hero while every row still fits under it', () => {
    expect(plan(336, 216, 4)).toMatchObject({ hero: true, context: false, rowPx: 24 });
    expect(plan(336, 216, 5)).toMatchObject({ hero: true, rowPx: 20 });
    expect(plan(336, 216, 7)).toMatchObject({ hero: false, rowPx: 24 });
    expect(plan(336, 216, 8)).toMatchObject({ hero: false, rowPx: 20 });
    expect(plan(336, 160, 4)).toMatchObject({ hero: false });
  });

  it('draws the day of every row where there is room for all of them', () => {
    expect(plan(336, 328, 4)).toMatchObject({ hero: true, context: true, rowPx: 40, strip: 'below' });
    expect(plan(336, 328, 8)).toMatchObject({ hero: true, context: false, rowPx: 24, strip: 'none' });
    expect(plan(680, 216, 4)).toMatchObject({ rowPx: 32, strip: 'middle' });
    expect(plan(680, 328, 8)).toMatchObject({ hero: true, rowPx: 24, strip: 'middle' });
    expect(plan(680, 216, 12).strip).toBe('none');
  });

  it('leaves the strips out where the list is too narrow for them', () => {
    // Half a page on a 1024 screen, and on a 1160 one.
    expect(plan(492, 216, 4)).toMatchObject({ hero: true, rowPx: 32, strip: 'none' });
    expect(plan(560, 216, 4).strip).toBe('middle');
  });

  it('is one column as long as every row fits in it', () => {
    // The names of six alarms in the first pane of the first page.
    expect(plan(680, 216, 6, false)).toMatchObject({ rowPx: 24, columns: 1 });
    expect(plan(680, 216, 8, false)).toMatchObject({ rowPx: 20, columns: 1 });
    // Two would be of 156px there, so the ones that matter are shown and the rest counted.
    expect(plan(680, 216, 12, false)).toMatchObject({ rowPx: 24, columns: 1 });
    // Across the page there is room for them beside each other.
    expect(plan(1368, 216, 12, false)).toMatchObject({ rowPx: 32, columns: 3 });
  });

  it('leaves out how long before a name is cut', () => {
    const rows = ['Basement smoke', 'Summer kitchen leak'].map((name) => item(name, false));
    expect(agesFit(rows, { w: 680, h: 216 }, 1)).toBe(true);
    expect(agesFit(rows, { w: 230, h: 216 }, 1)).toBe(false);
    expect(agesFit([item('Door', false)], { w: 230, h: 216 }, 1)).toBe(true);
  });

  it('draws none without history', () => {
    expect(plan(336, 328, 4, false).strip).toBe('none');
    expect(plan(680, 216, 4, false).strip).toBe('none');
  });
});
