import type { PaneBox, PaneHeight } from '../../layout/paneSize';
import { heroRoom, type LeadPlace } from '../pane/fit';
import { paneSizeFor } from '../../layout/paneSize';

// Px of the mark in front of the words, by pane height. The short one is the
// height of its row, the others stand on the hero's capitals.
export const NOTE_ICON: Record<PaneHeight, number> = { short: 24, regular: 32, tall: 40 };
// The words are 14px capitals, 16 in a tall pane.
const NOTE_PX: Record<PaneHeight, number> = { short: 14, regular: 14, tall: 16 };
// Barlow Semi Condensed 600 capitals with their tracking, a little over average.
const CAPS_EM = 0.62;
// Between the hero and the mark.
export const MARK_GAP = 16;
const ICON_GAP = 8;

// Is there room for the words beside this hero? `heroPx` is its width at the step
// of the pane, so the words give way before the hero does.
export function noteFits(box: PaneBox, heroPx: number, words: string, place: LeadPlace): boolean {
  const { h } = paneSizeFor(box.w, box.h);
  const note = MARK_GAP + NOTE_ICON[h] + ICON_GAP + words.length * CAPS_EM * NOTE_PX[h];
  return heroPx + note <= heroRoom(box, place);
}

// Px of the mark alone, in a regular pane.
export const NOTE_MIN = MARK_GAP + NOTE_ICON.regular;
