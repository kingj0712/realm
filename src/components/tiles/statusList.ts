// What a StatusListTile says about its rows as a whole, and how it lays them out.
// Pure; the tile only draws it.
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import type { GlyphKind } from '../pane';
import { FRAME, FRAME_SHORT, GROUP_GAP, NUMERAL_PX, lineWidth, roomUnderLead } from '../pane/fit';

export interface ListItem {
  id: string;
  name: string;
  // The state in a word: Open, Closed, Offline.
  word: string;
  // Its word for either state, now or not.
  words: { active: string; rest: string };
  active: boolean;
  // Nobody knows its state (offline, not found).
  unknown: boolean;
  glyph?: GlyphKind;
  // Epoch ms of its last real change, null when it is not known.
  since: number | null;
  // How long it has been like this: "35 min".
  held?: string;
}

// A door that is open is a state for five minutes. After that somebody forgot it.
export const OPEN_GRACE_MS = 5 * 60_000;

const only = (words: readonly string[]): string | null =>
  words.length > 0 && words.every((w) => w === words[0]) ? words[0] : null;

const lower = (word: string) => word.charAt(0).toLowerCase() + word.slice(1);

export interface RollUp {
  text: string;
  active: boolean;
  words: string[];
  // The same without the "All", for a phone half pane.
  short: { text: string; words: string[] };
}

export const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const withoutAll = (text: string) => capital(text.replace(/^All /, ''));

// The answer to the question the list is there for, in two words: "2 open", "All
// closed". `words` is every answer this list can give, for the size of the type.
export function rollUp(items: readonly ListItem[]): RollUp {
  const known = items.filter((i) => !i.unknown);
  const active = known.filter((i) => i.active);
  const rest = known.filter((i) => !i.active);
  const activeWord = lower(only((active.length > 0 ? active : items).map((i) => i.words.active)) ?? 'Active');
  const restWord = lower(only((rest.length > 0 ? rest : items).map((i) => i.words.rest)) ?? 'Clear');

  const say = (): string => {
    if (known.length === 0) return 'Offline';
    // One row: its own word is the answer.
    if (items.length === 1) return known[0].word;
    if (active.length > 0) {
      const all = active.length === items.length;
      return `${all ? 'All' : active.length} ${activeWord}`;
    }
    // One of them does not answer: do not vouch for it.
    if (known.length < items.length) return `${known.length} ${restWord}`;
    return `All ${restWord}`;
  };
  const text = say();
  const words =
    items.length === 1
      ? [text, items[0].words.active, items[0].words.rest]
      : [text, `All ${restWord}`, `All ${activeWord}`];
  return {
    text,
    active: active.length > 0,
    words,
    short: { text: withoutAll(text), words: words.map(withoutAll) },
  };
}

// As many of these as fit in one context line of `room` px, whole, and then how
// many more: "Take out trash, Mow lawn, +1 more". Not even one fits: it ends in an
// ellipsis, like any name.
export function asManyAsFit(all: readonly string[], room: number): string {
  for (let n = all.length; n > 0; n -= 1) {
    const left = all.length - n;
    const text = all.slice(0, n).join(', ') + (left > 0 ? `, +${left} more` : '');
    if (lineWidth(text) <= room) return text;
  }
  return all[0] ?? '';
}

// Which ones, for a pane with no room for rows: "Front 4 min, Patio 35 min".
export function whichOnes(items: readonly ListItem[], room: number): string {
  const noted = items.filter((i) => i.active);
  const silent = items.filter((i) => i.unknown);
  const say = (i: ListItem) => (i.held ? `${i.name} ${i.held}` : i.name);
  return asManyAsFit([...noted.map(say), ...silent.map((i) => `${i.name} ${lower(i.word)}`)], room);
}

export interface ListPlan {
  // The roll-up as the hero. Without it the header carries it and the rows get
  // the height.
  hero: boolean;
  // A line under it. The rows can be that line, and they need its 20px more.
  context: boolean;
  rowPx: number;
  // The last day of every row: in the line (wide panes), under it (tall narrow
  // ones), or not at all.
  strip: 'middle' | 'below' | 'none';
}

const AXIS = 16;

// Notes to self: the whole list beats a big word over half of it. The hero goes
// when that is what it takes to show every row, and the strips go before the
// hero does.
export function planList(box: PaneBox, count: number, history: boolean): string {
  const { cls, h } = paneSizeFor(box.w, box.h);
  const plan = (head: 'full' | 'hero' | 'none', rowPx: number, strip: ListPlan['strip'] = 'none') =>
    `${head}|${rowPx}|${strip}`;
  if (cls === 'S') return plan('full', 0);
  if (cls === 'W') return plan('full', 20);
  const body = box.h - (h === 'short' ? FRAME_SHORT : FRAME);

  if (cls === 'L') {
    // The hero has a column of its own.
    if (history && count * 32 + AXIS <= body) return plan('full', 32, 'middle');
    if (history && count * 24 + AXIS <= body) return plan('full', 24, 'middle');
    // Then two columns.
    return plan('full', Math.ceil(count / 2) * 32 <= body ? 32 : 24);
  }
  const bare = body - NUMERAL_PX[h] - GROUP_GAP;
  if (cls === 'M') {
    if (count * 24 <= bare) return plan('hero', 24);
    if (count * 20 <= bare) return plan('hero', 20);
    return plan('none', count * 24 <= body || count * 20 > body ? 24 : 20);
  }
  const under = roomUnderLead(box);
  const strip = cls === 'XL' ? 'middle' : 'below';
  const tallRow = cls === 'XL' ? 32 : 40;
  if (history && count * tallRow + AXIS <= under) return plan('full', tallRow, strip);
  if (history && cls === 'XL' && count * 24 + AXIS <= bare) return plan('hero', 24, strip);
  if (count * 24 <= under) return plan('full', 24);
  if (count * 24 <= bare) return plan('hero', 24);
  return plan('none', 24);
}

export function readPlan(text: string): ListPlan {
  const [head, rowPx, strip] = text.split('|');
  return {
    hero: head !== 'none',
    context: head === 'full',
    rowPx: Number(rowPx),
    strip: strip as ListPlan['strip'],
  };
}
