// How big the hero may be. Whole steps only (spec 3.6 rule 11): a number that
// does not fit takes the next smaller step, never a size in between, so a band
// of panes shows two or three sizes and not a different one per value.
//
// Notes to self:
// - The widths are arithmetic, not measured. Every IBM Plex Mono character is
//   0.6em wide, and the hero tracks at -0.02em. Words go by letter, because in
//   the label face an I is a third of a W: the table is the capitals of Barlow
//   Semi Condensed 600, measured, plus 0.06em of tracking. If a face is swapped
//   in tokens.css, measure both again.
// - A rung is a NAME. The px live in tokens.css (--hero-*, --hero-word-*), so a
//   device profile can change them; the px here are the desktop values and only
//   decide what fits.
import type { PaneBox, PaneHeight } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';

export type Rung = 'tall' | 'regular' | 'short' | 'min';

const RUNGS: readonly Rung[] = ['tall', 'regular', 'short', 'min'];
export const NUMERAL_PX: Record<Rung, number> = { tall: 56, regular: 44, short: 32, min: 20 };
// A caps word at 600 is far heavier than a numeral, so it sits a step lower.
const WORD_PX: Record<Rung, number> = { tall: 44, regular: 32, short: 24, min: 20 };
const UNIT_PX: Record<PaneHeight, number> = { short: 12, regular: 16, tall: 20 };

const NUMERAL_EM = 0.58;
// Letters that are not the usual 0.59em (tracking included).
const LETTER_EM: ReadonlyArray<[letters: string, em: number]> = [
  ['I., ', 0.3],
  ['1-/', 0.45],
  ['HUN', 0.64],
  ['M', 0.69],
  ['W%', 0.86],
];
const OTHER_LETTER_EM = 0.6;
const UNIT_EM = 0.56;
const UNIT_GAP = 4;

// Frame px that the hero's room is worked out from. They mirror tokens.css:
// --pane-inset-x, --micro-w, --graphic-w (and its -tall and -narrow), --col-gap,
// --lead-min.
export const INSET_X = 12;
const MICRO_W = 132;
const GRAPHIC_W = 96;
const GRAPHIC_W_TALL = 112;
const GRAPHIC_W_NARROW = 56;
export const COL_GAP = 16;
export const LEAD_MIN = 200;
// The widest a lead column gets beside a chart: a share of the body, and in a strip of 12
// columns no more than pane.css gives it. Without the second a headline was cut off in
// the widest pane there is.
const LEAD_SHARE = 0.45;
const LEAD_MAX = 300;
// Under this pane width a short pane has no room for a trend beside its hero.
const MICRO_MIN_PANE = 264;

export function numeralWidth(chars: number, unit: string, rung: Rung, height: PaneHeight): number {
  const tight = unit === '%' || unit === '\u00b0';
  const unitWidth = unit ? unit.length * UNIT_EM * UNIT_PX[height] + (tight ? 0 : UNIT_GAP) : 0;
  return chars * NUMERAL_EM * NUMERAL_PX[rung] + unitWidth;
}

// Width of a word in tracked capitals of the label face, in em.
function capsEm(text: string): number {
  let em = 0;
  for (const letter of text.toUpperCase()) {
    em += LETTER_EM.find(([letters]) => letters.includes(letter))?.[1] ?? OTHER_LETTER_EM;
  }
  return em;
}

export const wordWidth = (text: string, rung: Rung): number => capsEm(text) * WORD_PX[rung];
// The same at 12px: a control's label, the state word of a row.
export const capsWidth = (text: string): number => Math.ceil(capsEm(text) * 12);

// Px of one 12px line in the label face (a context line, the foot of a dial).
// Its digits are 6px each; the letters by eye, a little over what they measure.
export function lineWidth(text: string): number {
  let px = 0;
  for (const c of text) px += /\d/.test(c) ? 6 : /[A-Z]/.test(c) ? 6.5 : /[a-z]/.test(c) ? 5.6 : 2.8;
  return px;
}

// Px of a name in a row: 14px of the text face, in the weight of a row that matters.
export const nameWidth = (text: string): number => Math.ceil(lineWidth(text) * 1.34);

// The biggest step at or under the pane's own that fits in `room` px. The
// floor is the answer when nothing does: the text then ends in an ellipsis.
export function fitNumeral(chars: number, unit: string, room: number, height: PaneHeight): Rung {
  const steps = RUNGS.slice(RUNGS.indexOf(height));
  return steps.find((rung) => numeralWidth(chars, unit, rung, height) <= room) ?? 'min';
}

// A long number is written shorter before it is cut: 1,234,567.9, then
// 1,234,568, then 1.23M (Reading.forms). Picks the first form that fits at any
// step. Nothing fits: the shortest one, at the floor.
export function fitForms(
  forms: readonly string[],
  unit: string,
  room: number,
  height: PaneHeight,
): { form: number; rung: Rung } {
  const fits = forms.findIndex((text) => numeralWidth(text.length, unit, 'min', height) <= room);
  const form = fits < 0 ? forms.length - 1 : fits;
  return { form, rung: fitNumeral(forms[form].length, unit, room, height) };
}

// One step for every word of a set, so the word does not change size when the
// state does. Words drop two steps at most, and the third one only when it saves the
// word: in a tall pane of half a phone an open lock was UNLOCK...
export function fitWords(words: readonly string[], room: number, from: Rung): Rung {
  const steps = RUNGS.slice(RUNGS.indexOf(from));
  // The arithmetic is a little over what the letters measure, and that decides nothing
  // but the last step: there a word that nearly fits does, and it may take 4px of the
  // edge of the pane (.hero-word--min in pane.css).
  const fits = (rung: Rung) =>
    words.every((word) => wordWidth(word, rung) <= (rung === 'min' ? room * 1.05 + 4 : room));
  return steps.find(fits) ?? steps[Math.min(2, steps.length - 1)];
}

// Two vocabularies for one state: Leak detected and Clear, or Leak and Clear.
// The long one is used while it costs nothing. As soon as it would make the word
// smaller, the short one takes over: LEAK at full size beats LEAK DETECTED at
// half of it, and the pane's label already says what leaks. This is also what
// keeps CLEAR the size of CLOSED on the pane beside it.
export function fitVocabulary(
  long: readonly string[],
  short: readonly string[],
  room: number,
  from: Rung,
): { rung: Rung; form: 'long' | 'short' } {
  const rung = fitWords(long, room, from);
  if (short.length === 0) return { rung, form: 'long' };
  const shortRung = fitWords(short, room, from);
  const bigger = RUNGS.indexOf(shortRung) < RUNGS.indexOf(rung);
  const cut = long.some((word) => wordWidth(word, rung) > room);
  return bigger || cut ? { rung: shortRung, form: 'short' } : { rung, form: 'long' };
}

// Where the hero sits. BaseTile knows this and hands it down (LeadContext).
export interface LeadPlace {
  // Beside a pane graphic (the tank).
  graphic: boolean;
  // Something sits to its right in a short pane: a trend (true), or a dial of so many px.
  micro: boolean | number;
  // There is a flex column to its right in a W or L pane.
  split: boolean;
  // XL with the picture beside it (flexAtXL="side"): it has the left cell only.
  half?: boolean;
}

// Px of one of the two cells of an XL pane: --col-gap-split stands between them.
export const cellOf = (box: PaneBox): number => (box.w - 2 * INSET_X - 2 * COL_GAP) / 2;

// The list of an L pane stands beside the hero. Is there room in its rows for a strip
// between the name and the age? On a small laptop (490px) the strip came out as three
// pixels and pushed the words off the edge.
export const stripsFit = (box: PaneBox): boolean => paneSizeFor(box.w, box.h).cls !== 'L' || box.w >= 550;
// How wide it is: in an L pane it stands beside the hero, elsewhere from edge to edge.
export const listWidth = (box: PaneBox): number =>
  paneSizeFor(box.w, box.h).cls === 'L'
    ? box.w - 2 * INSET_X - COL_GAP - heroRoom(box, { graphic: false, micro: false, split: true })
    : box.w - 2 * INSET_X;
// And how many columns of 180px rows it has.
export const columnsAtL = (box: PaneBox): number => (box.w >= 632 ? 2 : 1);

// The width the hero has to itself, in px.
export function heroRoom(box: PaneBox, place: LeadPlace): number {
  const { cls, h, w } = paneSizeFor(box.w, box.h);
  let room = box.w - 2 * INSET_X;
  if (cls === 'S') {
    return place.micro ? room - (place.micro === true ? MICRO_W : place.micro) - COL_GAP : room;
  }
  if (place.graphic) {
    room -= w === 'narrow' ? GRAPHIC_W_NARROW + 8 : (h === 'tall' ? GRAPHIC_W_TALL : GRAPHIC_W) + COL_GAP;
  }
  if (cls === 'XL' && place.half) return cellOf(box);
  if ((cls === 'W' || cls === 'L') && place.split) {
    return Math.min(LEAD_MAX, Math.max(LEAD_MIN, room * LEAD_SHARE));
  }
  return room;
}

// Does a short pane have room for the trend beside this hero and the line under
// it? The words come first: neither is made smaller, or cut, to fit a chart in.
export function microFits(box: PaneBox, heroWidth: number, line: string = ''): boolean {
  return (
    paneSizeFor(box.w, box.h).cls === 'S' &&
    box.w >= MICRO_MIN_PANE &&
    fitsBeside(box, heroWidth, MICRO_W, line)
  );
}

// Is there room for something `side` px wide to the right of the hero and its
// line?
export function fitsBeside(box: PaneBox, heroWidth: number, side: number, line: string = ''): boolean {
  const room = box.w - 2 * INSET_X - side - COL_GAP;
  // The arithmetic takes a percent sign for a comma, and it is as wide as two letters:
  // "Since 1:21 AM, at 86%" was cut on a small laptop, from three in the morning until
  // the hour had two digits. The rest is for a system that sets text a little wider.
  const percents = line.split('%').length - 1;
  return heroWidth <= room && lineWidth(line) * 1.05 + percents * 6 <= room;
}

// In a W pane the hero, the block and the controls stand in one row, and on a small
// laptop that is 252px for the last two. Is there `least` px for the block beside
// `side` px of buttons? If not, the block goes: what is left of it at 28px is no
// slider and no week. True at every other size.
export function fitsInRow(box: PaneBox, least: number, side: number = 0, lead: number = LEAD_MIN): boolean {
  if (paneSizeFor(box.w, box.h).cls !== 'W') return true;
  const room = box.w - 2 * INSET_X - Math.max(LEAD_MIN, lead) - COL_GAP;
  return room - (side > 0 ? side + COL_GAP : 0) >= least;
}
// The least that is worth drawing there, in px. A slider is its travel and its handle.
export const SLIDER_MIN = 140;
export const DAYS_MIN = 160;
export const PLOT_MIN = 120;

// ---- height ----------------------------------------------------------------
//
// The same frame, top to bottom (spec 4.4 to 4.6). Notes to self: a pane can be
// dragged to any number of rows, so 160 and 188px panes exist next to the 216
// everything is designed at. What does not fit there is left out, never
// squeezed: these functions are how a slot finds out.
export const FRAME_SHORT = 40; // inset 8, header 20, gap 4, inset 8
export const FRAME = 48; // inset 8, header 20, gap 8, inset 12
const CONTEXT = 4 + 16;
export const GROUP_GAP = 16;
// The numbers under a trend, and the well's padding around it.
const TREND_FOOT = 16;
const WELL_PAD = 10;
// The numbers under a labeled range strip.
const STRIP_LABELS = 16;

// A trend shorter than this is a smudge (spec 7.3).
export const TREND_MIN = 28;
// A flex slot this tall holds a trend with its well and its numbers. Between the
// two there is still room for a bare line.
export const WELL_MIN = TREND_MIN + WELL_PAD + TREND_FOOT;
// And with one line of words under it but no well: 24px of line.
export const TREND_FOOT_MIN = 24 + TREND_FOOT;

// --touch-min in px, with a mouse and with a finger.
export const TOUCH_FINE = 32;
export const TOUCH_COARSE = 48;

const frameOf = (h: PaneHeight) => (h === 'short' ? FRAME_SHORT : FRAME);

// Px between the context line and the bottom of the pane, less the group gap:
// what the block under the hero gets in M, and the figures in the left column
// of L. 88 in a 216px pane. `foot` is what a footer takes from that (footPx).
export function roomUnderLead(box: PaneBox, foot: number = 0): number {
  const { h } = paneSizeFor(box.w, box.h);
  return box.h - frameOf(h) - NUMERAL_PX[h] - CONTEXT - GROUP_GAP - foot;
}

// Rows of controls a pane has room for (spec 7.6): one, and two in a tall pane.
// A pane that is nothing but controls (a thermostat, a cover) says how many it
// `wants`, and gets as many as stand under its hero without touching it.
export function footRows(box: PaneBox, wants?: number, touch: number = TOUCH_FINE): number {
  const { h } = paneSizeFor(box.w, box.h);
  if (wants == null || h === 'short') return h === 'tall' ? 2 : 1;
  let rows = Math.max(1, wants);
  while (rows > 1 && roomUnderLead(box, footPx(box, rows, touch)) < 0) rows -= 1;
  return rows;
}

// What `rows` rows of controls and the gap above them cost the block under the
// hero. Nothing in a short pane, where they stand beside it. `touch` is
// --touch-min in px: 32 with 8 between rows, or 48, which has its air built in.
export function footPx(box: PaneBox, rows: number, touch: number): number {
  if (rows === 0 || paneSizeFor(box.w, box.h).h === 'short') return 0;
  return GROUP_GAP + rows * touch + (touch > TOUCH_FINE ? 0 : (rows - 1) * 8);
}

// The height of the body over the controls, for as many of the `rows` as fit.
export const bodyOver = (box: PaneBox, rows: number, touch: number): number =>
  box.h - frameOf(paneSizeFor(box.w, box.h).h) - footPx(box, rows && footRows(box, rows, touch), touch);

// Does the range strip get the numbers under it? They cost the trend below them
// 16px, so not while that would push it under its minimum.
export function stripIsLabeled(box: PaneBox, foot: number = 0): boolean {
  return paneSizeFor(box.w, box.h).h !== 'short' && roomUnderLead(box, foot) - STRIP_LABELS >= WELL_MIN;
}

// The height of the plot inside a trend, or a little less: it assumes everything
// a tile could put around it (a labeled strip, a row of figures, a dial).
export function plotHeight(box: PaneBox, foot: number = 0): number {
  const { cls } = paneSizeFor(box.w, box.h);
  if (cls === 'S') return TREND_MIN;
  if (cls === 'W') return box.h - FRAME_SHORT - TREND_FOOT;
  if (cls === 'L') return box.h - FRAME - WELL_PAD - TREND_FOOT;
  const under = roomUnderLead(box, foot) - STRIP_LABELS - WELL_PAD - TREND_FOOT;
  return cls === 'M' ? under : under - 76;
}

// How many days of on/off history fit as one row each. A row is a 12px bar with
// air above and below it; squeezed under 16px seven bars run into one block. The
// oldest days go first.
const DAY_ROW = 16;
export function daysThatFit(box: PaneBox, wanted: number, foot: number = 0): number {
  const { cls } = paneSizeFor(box.w, box.h);
  // At T and XL a row of two figures stands under it. In W and L the controls
  // are in the hero's column and cost it nothing.
  const slot =
    cls === 'W'
      ? box.h - FRAME_SHORT
      : cls === 'L'
        ? box.h - FRAME
        : roomUnderLead(box, foot) - GROUP_GAP - 40;
  return Math.min(wanted, Math.max(1, Math.floor((slot - TREND_FOOT) / DAY_ROW)));
}

// A 12 column strip has room for stats beside its chart; a 6 column one does
// not.
const BAND_MIN_W = 900;
// Rows of figures (tag rows) are 20px each.
export const ROW_PX = 20;

// Does a pane of this size list its figures (the attrs slot) beside a chart? A
// tile asks because the line under the hero must then say something else. The
// column of an L pane needs room for three rows, or it would list a high and no
// low. Over a footer one will do, or a hole stands there: those panes count (4
// times, 2 h) and the first count says it. M is not here: it lists figures only
// when it has no chart.
export function listsFigures(box: PaneBox, foot: number = 0): boolean {
  const { cls } = paneSizeFor(box.w, box.h);
  if (cls === 'W') return box.w >= BAND_MIN_W;
  if (cls === 'L') return roomUnderLead(box, foot) >= (foot > 0 ? 1 : 3) * ROW_PX;
  return cls === 'T' || cls === 'XL';
}

// ---- controls ----------------------------------------------------------------

const SEGMENT_MIN = 56;
const SEGMENTS_MAX = 4;

// Does one button have room for its name next to what it says? If not, the value is
// what stays. 12px in from each side, 6 between, a 16px arrow.
export const nameFits = (name: string, value: string, width: number): boolean =>
  capsWidth(name) + capsWidth(value) + 24 + 12 + 16 + 2 <= width;

// Do these options fit beside each other in `width` px? They are all as wide as
// the widest, so one long word can turn the row into a single button. An
// ellipsis in a control is worse than one more press.
export function segmentsFit(labels: readonly string[], width: number): boolean {
  if (labels.length > SEGMENTS_MAX) return false;
  const widest = Math.max(SEGMENT_MIN, ...labels.map((label) => capsWidth(label) + 12));
  return labels.length * widest <= width;
}
