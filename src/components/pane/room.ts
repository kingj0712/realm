import { createContext, useContext, useSyncExternalStore } from 'react';
import { usePaneValue } from '../../layout/PaneContext';
import {
  COL_GAP,
  INSET_X,
  SLIDER_MIN,
  TOUCH_COARSE,
  TOUCH_FINE,
  bodyOver,
  capsWidth,
  fitsBeside,
  fitsInRow,
  footPx,
  heroRoom,
  listsFigures,
  numeralWidth,
  roomUnderLead,
  wordWidth,
} from './fit';
import { paneSizeFor } from '../../layout/paneSize';

// The questions a tile asks about room before it passes a slot. The px behind
// them are in fit.ts.

// Px the pane's footer takes from the block above it. BaseTile sets it, and
// everything that sizes itself by height reads it. A tile never sets this.
export const FootContext = createContext(0);
export const useFoot = () => useContext(FootContext);

// How many figures stand beside each other in an L pane without a chart, or 0. BaseTile
// knows that there is none. A column of rows would have to end somewhere there, and
// nothing under it ends at the same place.
export const OpenContext = createContext(0);
export const OPEN_CELL = 96;

// Is there `px` of height for the block under the hero? Only a regular pane can
// say no: it is the one that gets dragged between 150 and 216px, and the one
// where a footer takes half of what there is. Say how many `rows` of controls
// the pane has.
export function useRoomFor(px: number, rows: number = 0): boolean {
  const touch = useTouchPx();
  return usePaneValue(
    (box) => paneSizeFor(box.w, box.h).cls !== 'M' || roomUnderLead(box, footPx(box, rows, touch)) >= px,
  );
}

// Px of height a pane's body has over its `rows` rows of controls: for a picture
// that stands beside the hero and has to be square.
export function useRoomOver(rows: number): number {
  const touch = useTouchPx();
  return usePaneValue((box) => bodyOver(box, rows, touch));
}

// Does this pane list its figures (the `attrs` slot) next to a chart? Then the
// line under the hero should not say them as well: pass it to NumberContext.
export function useListsFigures(rows: number = 0): boolean {
  const touch = useTouchPx();
  return usePaneValue((box) => listsFigures(box, footPx(box, rows, touch)));
}

// Px a row of buttons takes, from their labels. Mirrors .btn in pane.css: 12px
// in from each side, never under 64px, 8px between two.
export const buttonsWidth = (labels: readonly string[]): number =>
  labels.reduce((sum, label) => sum + Math.max(64, capsWidth(label) + 26), 0) + (labels.length - 1) * 8;

// In a short pane the controls stand to the right of the hero. Is there room for
// `side` px of them there? If not, leave the footer out: the lamp still works,
// and the details have every control. True at every other size.
// The hero is a set of words (give all of them, like StateWord) or a number.
export function useRoomBeside(
  hero: { words: readonly string[] } | { value: string; unit?: string },
  lead: number,
  side: number,
  line: string = '',
): boolean {
  const width =
    'words' in hero
      ? Math.max(0, ...hero.words.map((word) => wordWidth(word, 'short')))
      : numeralWidth(hero.value.length, hero.unit ?? '', 'short', 'short');
  return usePaneValue(
    (box) => paneSizeFor(box.w, box.h).cls !== 'S' || fitsBeside(box, width + lead, side, line),
  );
}

// In a W pane: is there `least` px for the block beside `side` px of buttons (0 for
// none)? See fitsInRow. True at every other size.
export const useRoomInRow = (least: number, side: number = 0): boolean =>
  usePaneValue((box) => fitsInRow(box, least, side));

// In a short pane under a finger a slider stands beside the lamp, in the one row of 48px
// there is, and its value goes into the header. The lamp, 16 between the two, and what a
// slider needs at least.
export function useSliderBesideLamp(): boolean {
  const isFinger = useTouchPx() > TOUCH_FINE;
  const fits = usePaneValue(
    (box) => paneSizeFor(box.w, box.h).cls === 'S' && box.w - 2 * INSET_X - 40 - COL_GAP >= SLIDER_MIN,
  );
  return isFinger && fits;
}

// Is there room for one of these words behind the number, on the same line, in the
// smallest step of a state word? For a number that has a name (air quality).
export function useRoomAfter(
  hero: { value: string; unit?: string },
  lead: number,
  words: readonly string[],
  // The pane puts its picture beside the hero at XL too.
  half: boolean = false,
): boolean {
  const widest = Math.max(0, ...words.map((word) => wordWidth(word, 'min')));
  return usePaneValue((box) => {
    const { h } = paneSizeFor(box.w, box.h);
    const room = heroRoom(box, { graphic: false, micro: false, split: true, half });
    return lead + numeralWidth(hero.value.length, hero.unit ?? '', h, h) + COL_GAP + widest <= room;
  });
}

// --touch-min in px, for the arithmetic: 32 with a mouse, 48 with a finger.
// Notes to self: it reads the same media query as tokens.css. When the wall and
// phone profiles arrive (data-profile) this has to follow them too.
const COARSE = '(pointer: coarse)';
const query = () => (typeof window.matchMedia === 'function' ? window.matchMedia(COARSE) : null);
const subscribeCoarse = (onChange: () => void) => {
  const q = query();
  q?.addEventListener('change', onChange);
  return () => q?.removeEventListener('change', onChange);
};
export const useTouchPx = (): number =>
  useSyncExternalStore(subscribeCoarse, () => (query()?.matches ? TOUCH_COARSE : TOUCH_FINE));
