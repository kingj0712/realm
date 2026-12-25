// What a dashboard is made of, as it is saved: every pane is JSON and is drawn from that
// alone.

// The widths of src/layout/grid.ts.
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
  // The top left cell and the span, on the 12 columns of a desktop. That is the layout
  // that is saved; narrower screens are worked out from it.
  x: number;
  y: number;
  w: number;
  h: number;
  // The order somebody gave the panes on a narrow screen (src/layout/phoneOrder.ts).
  layouts?: Partial<Record<Breakpoint, BreakpointSlot>>;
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
  // How an older Realm says one of the options: this prop, set to true. The field shows it as
  // that option, writes both, so that it still counts when somebody goes back to the older
  // one, and takes both away.
  older?: { prop: string; means: string };
}

export type PropsSchema = Record<string, PropDescriptor>;

export interface TileMeta {
  type: string;
  name: string;
  description: string;
  defaultColSpan: number;
  // The size a new pane of this type gets, one of the classes below.
  defaultRowSpan: number;
  defaultProps: Record<string, unknown>;
  schema: PropsSchema;
}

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
