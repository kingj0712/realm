import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';

// How big the time may be. The clock is the one hero that goes past 56px: on a
// wall it is what the pane is for. Still whole steps, so two clocks of one size
// match.
const STEPS = [176, 144, 112, 88, 72, 56, 44, 32, 24] as const;

// Px of the longest time of a day at one step: five characters, or eight with the
// seconds, in the readout face. AM or PM is a unit of a third of the size, 12px at
// least. Not the time it is now, or 9:59 and 10:00 would differ.
export interface ClockShape {
  seconds: boolean;
  twelve: boolean;
}
export function timeWidth(px: number, { seconds, twelve }: ClockShape): number {
  return (seconds ? 8 : 5) * 0.58 * px + (twelve ? Math.max(12, px * 0.3) * 1.25 + 4 : 0);
}

export interface ClockFit {
  px: number;
  // Px left under the time and the date, and to the right of them.
  below: number;
  beside: number;
}

const DATE = 28;
const SHEET_W = 224;

export function clockFit(box: PaneBox, shape: ClockShape): ClockFit {
  const { cls, h } = paneSizeFor(box.w, box.h);
  const body = { w: box.w - 24, h: box.h - (h === 'short' ? 40 : 48) };
  if (h === 'short') {
    // The baseline of the short panes beside it.
    const px = [32, 24].find((s) => timeWidth(s, shape) <= body.w) ?? 20;
    return { px, below: 0, beside: body.w - 200 - 16 };
  }
  const wide = cls === 'L' || cls === 'XL';
  const room = {
    w: wide ? body.w - SHEET_W - 32 : body.w,
    // A sheet of six weeks goes under it in a tall narrow pane, a day bar in the
    // others.
    h: body.h - DATE - (cls === 'T' ? 16 + 140 : cls === 'XL' ? 16 + 56 : 44),
  };
  const px = STEPS.find((s) => s <= room.h && timeWidth(s, shape) <= room.w) ?? 24;
  return { px, below: body.h - px - DATE - 16, beside: wide ? SHEET_W : 0 };
}
