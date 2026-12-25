// The sizes a pane type is good at, and their names. Pure.
//
// Notes to self:
// - The classes are the ones of docs/design/pane-evaluation.md 7.10. Its notes "after
//   C16" and so on are history: every type draws something finished at every class now.
//   When the looks exist (editor.md section 4) sizesFor reads theirs and this table goes.
// - The first one is the one to recommend. It is what the registry gives a new pane now.

import { collides, type GridItem, type Rect } from '../../layout/grid';
import { SIZE, type SizeClass } from '../types';

const TABLE: Record<string, string> = {
  ValueTile: 'S M W L',
  StatusTile: 'S M W',
  AlarmTile: 'S W',
  ToggleTile: 'S',
  ButtonTile: 'S M W',
  SceneButtonTile: 'S W',
  PersonTile: 'S W',
  CountdownTile: 'S W',
  SetpointTile: 'S M W L',
  SliderTile: 'S M W',
  ColorPickerTile: 'M S W L XL',
  LightFanTile: 'M S W',
  CurtainTile: 'M S W L',
  BlindsTile: 'M S W L XL',
  VacuumTile: 'S M W',
  MediaPlayerTile: 'M S W L XL',
  TankTile: 'M S W L XL',
  GaugeTile: 'M S W L XL',
  DonutTile: 'M S W L XL',
  BarTile: 'S W M L',
  SparklineTile: 'S M W L',
  HistoryBarsTile: 'M S W L XL BANNER',
  HeatmapTile: 'M S W L XL BANNER',
  PlotTile: 'L S M W XL BANNER',
  ClockTile: 'S M W L XL',
  WeatherTile: 'L S M W XL',
  WindCompassTile: 'M S W L XL',
  SunMoonTile: 'M S W L XL',
  WeatherRadarTile: 'XL M L',
  TimerTile: 'M S W L XL',
  CameraTile: 'XL S M W L',
  AreaListTile: 'L S M W XL',
  MultiMetricTile: 'W S M L XL BAND',
  StatusListTile: 'M S T W L XL',
  PresenceListTile: 'S M W L XL',
  CalendarTile: 'M S T W L XL',
  TodoListTile: 'M S T W L XL',
  NotificationFeedTile: 'M S T W L XL',
  WeeklyDigestTile: 'L S M XL',
  NetworkTile: 'M S W L XL',
  ServerStatsTile: 'S M W L XL',
  NASTile: 'M S W L XL',
  SpeedTestTile: 'M S W L XL',
  StarlinkTile: 'M S W L XL',
  UDMTile: 'S M W L XL',
  HomelabTile: 'M S T W L XL',
  EnergyFlowTile: 'L S M W XL',
  SankeyTile: 'L S M W XL',
  ClimateThermostatTile: 'M S W L XL',
  AirPurifierTile: 'M S W L XL',
  HVACScheduleTile: 'L S M W XL BANNER',
  ApplianceTile: 'S M W L XL',
  LaundryTile: 'M S W L XL',
  IrrigationTile: 'M S T W L',
  BeehiveTile: 'M S W L XL',
  TrashScheduleTile: 'S M W',
  GeneratorTile: 'S M W',
  MailboxTile: 'S W',
  VehicleTile: 'M S W L',
  HeaderTile: 'HEADER',
};

// A type nobody wrote down (one that was removed) can still be any of the usual ones.
const ANY = 'S M T W L XL';

export const sizesFor = (type: string): SizeClass[] => (TABLE[type] ?? ANY).split(' ') as SizeClass[];

const NAMES: Record<SizeClass, string> = {
  S: 'Small',
  M: 'Medium',
  T: 'Tall',
  W: 'Wide',
  L: 'Large',
  XL: 'Extra large',
  BAND: 'Full width',
  BANNER: 'Full width, tall',
  HEADER: 'Header',
};
export const sizeName = (size: SizeClass): string => NAMES[size];

export interface Span {
  w: number;
  h: number;
}
const sameSpan = (a: Span, b: Span) => a.w === b.w && a.h === b.h;

export const classOf = (span: Span): SizeClass | null =>
  (Object.keys(SIZE) as SizeClass[]).find((cls) => sameSpan(SIZE[cls], span)) ?? null;
export const spanName = (span: Span): string => {
  const cls = classOf(span);
  return cls ? NAMES[cls] : 'Own size';
};

// The narrowest and the lowest this type is good at.
export function leastSpan(type: string): Span {
  const spans = sizesFor(type).map((cls) => SIZE[cls]);
  return { w: Math.min(...spans.map((s) => s.w)), h: Math.min(...spans.map((s) => s.h)) };
}

const fits = (rect: Rect, others: readonly Rect[], cols: number): boolean =>
  rect.x >= 0 && rect.x + rect.w <= cols && rect.y >= 0 && !others.some((o) => collides(rect, o));

export type Edge = 'e' | 's' | 'se';

// What the edge that is dragged can go to: the sizes of the type, and the size the pane has
// now. Dragging the right edge leaves the height alone and the other way round, so a pane
// of a height that is no class still gets the widths.
export function offeredSpans(item: GridItem & { type: string }, edge: Edge): Span[] {
  const now = { w: item.w, h: item.h };
  const spans = [now];
  for (const cls of sizesFor(item.type)) {
    const size = SIZE[cls];
    const span =
      edge === 'e' ? { w: size.w, h: item.h } : edge === 's' ? { w: item.w, h: size.h } : { ...size };
    const known = classOf(span);
    // A width and a height that are both fine need not be fine together.
    if (edge !== 'se' && classOf(now) && (!known || !sizesFor(item.type).includes(known))) continue;
    if (!spans.some((s) => sameSpan(s, span))) spans.push(span);
  }
  return spans;
}

// The ones that touch no neighbor and stay on the page, from where the pane stands.
export function reachableSpans(
  item: GridItem & { type: string },
  items: readonly GridItem[],
  edge: Edge,
  cols: number,
): Span[] {
  const others = items.filter((o) => o.id !== item.id);
  return offeredSpans(item, edge).filter((span) => fits({ x: item.x, y: item.y, ...span }, others, cols));
}

// The nearest of them to what the pointer asks for, in px.
export function nearestSpan(
  spans: readonly Span[],
  want: { width: number; height: number },
  px: (span: Span) => { width: number; height: number },
): Span {
  let best = spans[0];
  let least = Infinity;
  for (const span of spans) {
    const { width, height } = px(span);
    const off = Math.hypot(width - want.width, height - want.height);
    if (off < least) [best, least] = [span, off];
  }
  return best;
}

// Any size (Alt): as asked for, but not under what the type can show and not into a
// neighbor. `held` says why it is not what was asked for.
export function freeSpan(
  item: GridItem & { type: string },
  items: readonly GridItem[],
  want: Span,
  cols: number,
): { span: Span; held: 'small' | 'room' | null } {
  const others = items.filter((o) => o.id !== item.id);
  const least = leastSpan(item.type);
  const w = Math.min(cols - item.x, Math.max(least.w, Math.round(want.w)));
  const h = Math.max(least.h, Math.round(want.h));
  const isFree = (span: Span) => fits({ x: item.x, y: item.y, ...span }, others, cols);
  const isSmall = Math.round(want.w) < least.w || Math.round(want.h) < least.h;
  if (isFree({ w, h })) return { span: { w, h }, held: isSmall ? 'small' : null };
  // As much of it as there is, the largest first. Something always fits: the size it has.
  let span = { w: item.w, h: item.h };
  for (let tryW = w; tryW >= Math.min(w, item.w); tryW--) {
    for (let tryH = h; tryH >= Math.min(h, item.h); tryH--) {
      if (tryW * tryH > span.w * span.h && isFree({ w: tryW, h: tryH })) span = { w: tryW, h: tryH };
    }
  }
  return { span, held: 'room' };
}
