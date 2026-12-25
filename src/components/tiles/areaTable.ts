// Rooms as a table: which column a cell belongs in, how wide the columns are, and
// how much of it a pane has room for. Pure; the tile draws it.
import type { ReactNode } from 'react';
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import type { TileStatus } from './BaseTile';
import type { Reading, Thresholds } from '../pane';
import {
  FRAME,
  FRAME_SHORT,
  GROUP_GAP,
  INSET_X,
  LEAD_MIN,
  NUMERAL_PX,
  capsWidth,
  lineWidth,
  roomUnderLead,
  wordWidth,
} from '../pane/fit';
import { columnsThatFit } from '../pane/rows';

// One cell of a row, the way it is saved. Every cell watches its own entity.
export interface ValueCell {
  type: 'value';
  entityId: string;
  precision?: number;
  unit?: string;
  icon?: ReactNode;
  thresholds?: Thresholds;
}
export interface BinaryCell {
  type: 'binary';
  entityId: string;
  icon?: ReactNode;
  activeWhen?: 'on' | 'off';
  // How serious the active state is. 'info' (the default) is only brighter, 'warn'
  // and 'alarm' put the mark on the cell and light the pane.
  activeStatus?: TileStatus;
}
export interface ToggleCell {
  type: 'toggle';
  entityId: string;
  icon?: ReactNode;
}
export type AreaCell = ValueCell | BinaryCell | ToggleCell;

export interface AreaRow {
  label?: string;
  cells: AreaCell[];
}

// A cell as it is drawn.
export interface TableCell {
  cell: AreaCell;
  // What it is of: temperature, occupancy, light. Cells of one kind share a column.
  kind: string;
  // Null when there is no reading (offline, not found) or it is a word.
  reading: Reading | null;
  unit: string;
  // The state in a word: Occupied, On, Offline.
  word: string;
  active: boolean;
  unknown: boolean;
  status: TileStatus;
  // It can be switched to the other side from here.
  switches?: boolean;
}

export interface Column {
  id: string;
  type: AreaCell['type'];
  head: string;
}

export interface Table {
  columns: Column[];
  // Per row, a cell or nothing for every column.
  rows: Array<{ id: string; name: string; cells: Array<TableCell | null> }>;
}

// What stands over a column. A kind that is not here gets no heading, and a table
// with no headings at all gets no row for them.
const HEADS: Record<string, string> = {
  temperature: 'Temp',
  humidity: 'Humidity',
  carbon_dioxide: 'CO2',
  pm25: 'PM2.5',
  illuminance: 'Light',
  battery: 'Battery',
  power: 'Power',
  energy: 'Energy',
  occupancy: 'Presence',
  presence: 'Presence',
  motion: 'Motion',
  door: 'Door',
  window: 'Window',
  moisture: 'Water',
  light: 'Light',
  fan: 'Fan',
  switch: 'Switch',
  lock: 'Lock',
};

// Saved rows are plain lists, and one room may have no humidity sensor. Cells of the
// same kind still stand under each other: a column is a kind, in the order the
// rooms bring them up, and a room without one has a blank there.
export function tableOf(rows: ReadonlyArray<{ name: string; cells: readonly TableCell[] }>): Table {
  const columns: Column[] = [];
  // A list of switches, one per row, is no table: they stand under each other whether it is
  // a lamp or the plug a lamp hangs on, and "Light" over a list of lights says nothing.
  const isList =
    rows.length > 1 && rows.every(({ cells: [one, two] }) => one?.cell.type === 'toggle' && !two);
  const placed = rows.map(({ name, cells }) => {
    const seen = new Map<string, number>();
    const at = new Map<string, TableCell>();
    let last = -1;
    for (const cell of cells) {
      // Not in Home Assistant any more: nobody can say what it was of.
      if (!cell.kind) continue;
      const kind = isList ? 'toggle' : `${cell.cell.type}|${cell.kind}`;
      const nth = seen.get(kind) ?? 0;
      seen.set(kind, nth + 1);
      const id = `${kind}|${nth}`;
      at.set(id, cell);
      const known = columns.findIndex((c) => c.id === id);
      if (known < 0)
        columns.splice(last + 1, 0, {
          id,
          type: cell.cell.type,
          head: isList ? '' : (HEADS[cell.kind] ?? ''),
        });
      last = known < 0 ? last + 1 : known;
    }
    return { name, at, lost: cells.filter((c) => !c.kind) };
  });
  // Those go in the first column of their type that has room for them.
  for (const { at, lost } of placed) {
    lost.forEach((cell, i) => {
      const free = columns.find((c) => c.type === cell.cell.type && !at.has(c.id));
      const id = free?.id ?? `lost|${cell.cell.entityId}|${i}`;
      if (!free) columns.push({ id, type: cell.cell.type, head: '' });
      at.set(id, cell);
    });
  }
  return {
    columns,
    rows: placed.map(({ name, at }, i) => ({
      id: `${i}|${name}`,
      name,
      cells: columns.map((c) => at.get(c.id) ?? null),
    })),
  };
}

export const isSerious = (cell: TableCell | null): boolean =>
  cell != null && (cell.status === 'warn' || cell.status === 'alarm');

// ---- widths -----------------------------------------------------------------

const MARK = 14 + 4;
const SWITCH = 36;
const DOT = 16;
export const GAP = 16;
const GAP_TIGHT = 12;

// Px of one reading: 0.6em a digit, and its unit in the label face.
const readingPx = (text: string, unit: string, px: number) =>
  Math.ceil(text.length * 0.6 * px + (unit ? lineWidth(unit) + (unit === '%' ? 1 : 4) : 0));

// How the cells are drawn: the size of the numbers, headings over the columns, the
// state in a word beside its dot, and a switch where there is height for one.
export interface Look {
  px: number;
  heads: boolean;
  words: boolean;
  press: boolean;
}

// Px one cell takes in a room's own line, where nothing has to line up.
const cellPx = (c: TableCell, px: number): number => {
  if (c.cell.type !== 'value') return DOT;
  const body = c.reading ? readingPx(c.reading.text, c.unit, px) : capsWidth(c.word);
  return body + (isSerious(c) ? MARK : 0);
};

// The cells a line of `room` px holds, whole, in their own order. What is past its
// limit is never the one left out, and the first reading goes before the others.
export function cellsThatFit(cells: readonly TableCell[], room: number, px: number): TableCell[] {
  const wanted = [...cells.filter(isSerious), ...cells.filter((c) => !isSerious(c))];
  const kept = new Set<TableCell>();
  let left = room + GAP_TIGHT;
  for (const cell of wanted) {
    const need = cellPx(cell, px) + GAP_TIGHT;
    if (need > left) continue;
    left -= need;
    kept.add(cell);
  }
  return cells.filter((c) => kept.has(c));
}

// Px a column needs, from everything that stands in it right now.
export function columnPx(table: Table, index: number, { px, heads, words, press }: Look): number {
  const column = table.columns[index];
  const cells = table.rows.flatMap((r) => r.cells[index] ?? []);
  const head = heads ? capsWidth(column.head) : 0;
  const each = cells.map((c) => {
    if (c.unknown) return c.cell.type === 'value' ? capsWidth(c.word) : DOT;
    if (c.cell.type === 'toggle') return press ? SWITCH : DOT;
    if (c.cell.type === 'binary') return DOT + (words ? 8 + capsWidth(c.word) : 0);
    return c.reading ? readingPx(c.reading.text, c.unit, px) : capsWidth(c.word);
  });
  const marked = cells.some((c) => c.cell.type === 'value' && isSerious(c));
  return Math.max(head, ...each.map((w) => w + (marked ? MARK : 0)));
}

export interface Fit {
  // Px for the names, where something else takes the width that is left.
  names: number;
  // Indexes of the columns that are shown.
  columns: number[];
  widths: number[];
  heads: boolean;
  gap: number;
}

// A 14px name in the body face against a 12px line in the label face.
const BODY_FACE = 1.4;
const NAME_MIN = 52;
const NAME_MAX = 120;

// As much of the table as `room` px hold beside the names: with headings, without
// them, and then without the columns that matter least. The first reading, the
// switches and whatever is past its limit are the last to go.
export function fitTable(table: Table, room: number, look: Look): Fit {
  const names = Math.max(
    NAME_MIN,
    ...table.rows.map((r) => Math.min(NAME_MAX, lineWidth(r.name) * BODY_FACE)),
  );
  const all = table.columns.map((_, i) => i);
  const first = table.columns.findIndex((c) => c.type === 'value');
  const serious = (i: number) => table.rows.some((r) => isSerious(r.cells[i]));
  const byWorth = [
    ...all.filter((i) => table.columns[i].type === 'binary').reverse(),
    ...all.filter((i) => table.columns[i].type === 'value' && i !== first).reverse(),
    ...all.filter((i) => table.columns[i].type === 'toggle').reverse(),
  ];
  const dropped = [...byWorth.filter((i) => !serious(i)), ...byWorth.filter(serious)];
  const build = (columns: number[], heads: boolean, gap: number): Fit => ({
    names,
    columns,
    widths: columns.map((i) => columnPx(table, i, { ...look, heads })),
    heads,
    gap,
  });
  const fits = (fit: Fit) =>
    names + fit.widths.reduce((sum, w) => sum + w, 0) + fit.columns.length * fit.gap <= room;
  const heads = look.heads && table.columns.some((c) => c.head);
  for (let n = 0; n <= dropped.length; n += 1) {
    const left = all.filter((i) => !dropped.slice(0, n).includes(i));
    const tries = heads
      ? [build(left, true, GAP), build(left, false, GAP_TIGHT)]
      : // The tight gap is for when it would not fit otherwise.
        [build(left, false, GAP), build(left, false, GAP_TIGHT)];
    const fit = tries.find(fits);
    if (fit) return fit;
  }
  return build(first < 0 ? [] : [first], false, GAP_TIGHT);
}

// Px of the whole table with its headings, in the big numbers of a high row.
export function tablePx(table: Table): number {
  const all = table.columns.map((_, i) => i);
  const look: Look = { px: 20, heads: true, words: false, press: true };
  return NAME_MIN + all.reduce((sum, i) => sum + columnPx(table, i, look) + GAP, 0);
}

// ---- heights ------------------------------------------------------------------

export interface AreaPlan {
  // Rows of a table, every room a card beside the others, a phone's two lines, or
  // the one thing that matters most about each room.
  look: 'table' | 'cards' | 'pairs' | 'lines';
  hero: boolean;
  context: boolean;
  heads: boolean;
  rowPx: number;
}

const HEAD_PX = 20;
// Under this a switch has no room, and the cell shows its state instead.
export const SWITCH_ROW = 32;
// Rooms in columns, in a short wide pane with too many for cards.
export const COLUMN_PX = 280;
const COLUMN_GAP = 32;

interface AreaNeeds {
  switches: boolean;
  // The word that would be the hero. Null for a list of readings only.
  summary: string | null;
  // What one room needs to stand beside another, and what all of the table needs.
  cardPx: number;
  tablePx: number;
}

export function planAreas(
  box: PaneBox,
  count: number,
  { switches, summary, cardPx, tablePx }: AreaNeeds,
  touch: number,
): string {
  const { cls, h, w } = paneSizeFor(box.w, box.h);
  const plan = (look: AreaPlan['look'], head: 'full' | 'hero' | 'none', rowPx: number, heads: boolean) =>
    `${look}|${head}|${rowPx}|${heads ? 1 : 0}`;
  const low = switches ? Math.max(touch, SWITCH_ROW) : 24;
  const high = Math.max(low, 40);
  const tall = Math.max(low, 48);
  // The highest row at which every room is there.
  const row = (room: number) => [tall, high, Math.max(low, SWITCH_ROW), low].find((px) => count * px <= room);

  if (cls === 'W') {
    if (count <= columnsThatFit(box.w - 2 * INSET_X, cardPx, COLUMN_GAP))
      return plan('cards', 'none', 64, false);
    return plan('table', 'none', 20, false);
  }
  if (cls === 'S') {
    const room = box.h - FRAME_SHORT;
    if (w === 'narrow') return plan('lines', 'none', 20, false);
    return plan('table', 'none', count * low <= room ? low : 20, false);
  }
  const body = box.h - FRAME;
  if (w === 'narrow') {
    // Two lines a room, 20 for the name and 20 for what is in it.
    if (h === 'tall' && summary && count * tall <= roomUnderLead(box))
      return plan('pairs', 'full', tall, false);
    return plan('pairs', 'none', count * tall <= body ? tall : high, false);
  }
  if (cls === 'L') {
    const px = row(body - HEAD_PX);
    // Beside the hero there are 250px on a small laptop. The table lost its headings
    // there, and then the space between its columns, with the hero over 110 empty px.
    // The count goes in the header instead.
    const beside = summary != null && tablePx <= tableRoom(box, summary);
    return plan('table', beside ? 'full' : 'none', px ?? low, px != null);
  }
  const under = roomUnderLead(box);
  const bare = body - NUMERAL_PX[h] - GROUP_GAP;
  if (summary) {
    const px = row(under - HEAD_PX);
    if (px) return plan('table', 'full', px, true);
    if (count * low + HEAD_PX <= bare) return plan('table', 'hero', low, true);
  }
  const px = row(body - HEAD_PX);
  return plan('table', 'none', px ?? low, px != null);
}

export function readAreaPlan(text: string): AreaPlan {
  const [look, head, rowPx, heads] = text.split('|');
  return {
    look: look as AreaPlan['look'],
    hero: head !== 'none',
    context: head === 'full',
    heads: heads === '1',
    rowPx: Number(rowPx),
  };
}

// Px a row of the table has: all of the pane, what the word that is the hero leaves
// beside it at L, or one of the columns of a short wide pane.
export function tableRoom(box: PaneBox, hero: string | null): number {
  const width = box.w - 2 * INSET_X;
  const { cls } = paneSizeFor(box.w, box.h);
  if (cls === 'L' && hero) return width - Math.max(LEAD_MIN, 44 + wordWidth(hero, 'regular')) - GAP;
  if (cls !== 'W') return width;
  const across = columnsThatFit(width, COLUMN_PX, COLUMN_GAP);
  return Math.floor((width - (across - 1) * COLUMN_GAP) / across);
}

const CARD: Look = { px: 20, heads: false, words: false, press: true };

// Px a room needs as a card: its cells beside each other, in the big numbers.
export const cardPx = (table: Table): number =>
  Math.max(
    96,
    table.columns.reduce((sum, _, i) => sum + columnPx(table, i, CARD) + GAP_TIGHT, 0),
  );

// A trend shorter than this next to a name is a squiggle.
export const TREND_PX = 90;
