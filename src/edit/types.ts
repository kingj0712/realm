// Edit-mode schema. Tile configs are JSON-serializable so the whole layout
// can persist to localStorage (or HA frontend.set_user_data later) and be
// re-rendered from config alone.

// Breakpoint keys mirror Overview's RGL breakpoints. Keep this in sync with
// BREAKPOINTS/COLS in src/pages/Overview.tsx — values are not stored here
// because RGL needs them at render time, not in saved layouts.
export type Breakpoint = 'lg' | 'md' | 'sm' | 'xs';

export interface BreakpointSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutItem {
  id: string;
  type: string;
  // iOS-style explicit grid coordinates. (x, y) is the top-left cell; (w, h)
  // is the span in cells. These act as the canonical fallback and are what
  // gets edited in "all breakpoints" mode (the default).
  x: number;
  y: number;
  w: number;
  h: number;
  // Optional per-breakpoint overrides. When the active breakpoint has a
  // matching slot, RGL uses it; otherwise the canonical x/y/w/h above apply.
  // Layouts written before this field existed simply omit it and behave as
  // they always did. Editing in "current breakpoint only" mode (future UI)
  // will populate the matching slot here.
  layouts?: Partial<Record<Breakpoint, BreakpointSlot>>;
  // Legacy aliases (still readable from old saved configs during transition,
  // but new code uses w/h above).
  colSpan?: number;
  rowSpan?: number;
  props: Record<string, unknown>;
}

// What a field of the panel is. All of them are words, numbers and choices: whatever a
// prop looks like when it is saved, nobody writes it down as JSON.
export type PropKind =
  | 'entity'
  | 'string'
  | 'number'
  | 'boolean'
  | 'icon'
  | 'select'
  | 'date' // a day, with or without a time
  | 'limits' // warn and alarm, above and below
  | 'words' // what to call a state, and how serious it is
  | 'action' // an action of Home Assistant of somebody's own
  | 'range' // from and to
  | 'rows';

// The kinds of lists, see panel/rowKinds.ts.
export type RowKind =
  'readings' | 'states' | 'zones' | 'people' | 'table' | 'cells' | 'watched' | 'extras' | 'flows' | 'hosts';

export interface PropDescriptor {
  kind: PropKind;
  label: string;
  optional?: boolean;
  domains?: string[]; // which entities make sense here
  options?: ReadonlyArray<{ value: string | boolean; label: string }>; // of a select
  rowKind?: RowKind;
  // What the pane does as long as nobody says anything, in the empty field.
  empty?: string;
  // One line under the field, where the label cannot say it.
  note?: string;
  // Behind a number.
  unit?: string;
  // A switch that is on as long as nobody says otherwise.
  on?: boolean;
  // Where the panel shows it, when that is not where its kind would go (panel/plan.ts):
  // first, because the pane is about nothing without it, or under More.
  place?: 'first' | 'more';
  // Short enough to share a line with the next one.
  half?: boolean;
  // Saying this takes back another one: with an address of its own a pane is no sample.
  unsets?: string;
}

export type PropsSchema = Record<string, PropDescriptor>;

export interface TileMeta {
  type: string;
  name: string;
  description: string;
  defaultColSpan: number;
  // Rows a new pane of this type gets. Every registry entry sets it to one of
  // the SIZE classes below (the interim defaults of docs/design/pane-evaluation.md
  // 7.10). Optional only so a type added without it still lands somewhere sane
  // (DEFAULT_FALLBACK_ROW_SPAN).
  defaultRowSpan?: number;
  defaultProps: Record<string, unknown>;
  schema: PropsSchema;
}

export const DEFAULT_FALLBACK_ROW_SPAN = 7; // 188px when defaultRowSpan is unset

// ---- Size classes (layout grammar, docs/design/pane-evaluation.md 5.2) -----
//
// One cell is 3 columns by CELL_H rows. Panes come in three widths (3, 6, 12)
// and three heights (1, 2 or 3 cells), plus the 2-row section header. Because
// the heights are whole cells, stacks line up exactly: S + S is as tall as M,
// S + M as tall as XL.
//
// CELL_H is the one number to change if the taller cell is ever wanted (5 rows
// gives S 132px, M 272px, XL 412px). The templates in sampleLayouts.ts and the
// registry defaults in tileRegistry.tsx are written in classes, so they follow
// it. Layouts users already saved keep the sizes they were saved with.
export const CELL_H = 4;

export type SizeClass = 'S' | 'M' | 'T' | 'W' | 'L' | 'XL' | 'BAND' | 'BANNER' | 'HEADER';

// px at the 1368px desktop grid: S 336x104, M 336x216, T 336x328, W 680x104,
// L 680x216, XL 680x328, BAND 1368x104, BANNER 1368x216, HEADER 1368x48.
export const SIZE: Record<SizeClass, { w: number; h: number }> = {
  S: { w: 3, h: CELL_H },
  M: { w: 3, h: 2 * CELL_H },
  T: { w: 3, h: 3 * CELL_H },
  W: { w: 6, h: CELL_H },
  L: { w: 6, h: 2 * CELL_H },
  XL: { w: 6, h: 3 * CELL_H },
  BAND: { w: 12, h: CELL_H },
  BANNER: { w: 12, h: 2 * CELL_H },
  HEADER: { w: 12, h: 2 },
};
