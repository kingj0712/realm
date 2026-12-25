import type { FC, ReactNode } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { paneSizeFor, type PaneHeight } from '../../layout/paneSize';
import { NOTE_ICON, noteFits } from './heroNoteFit';

interface HeroNoteProps {
  // Draws the mark at the size of the pane.
  icon: (size: number) => ReactNode;
  // Natural case, the capitals are CSS. Left out where it does not fit (ask
  // useNoteFits), and then the tile says it in the context line.
  text?: string;
}

// What the number is about, beside it on the same baseline: a sky and "Partly
// cloudy" after 54, a recycling mark and "Recycling" after 2 days. Goes in the
// `primary` slot, after the hero.
export const HeroNote: FC<HeroNoteProps> = ({ icon, text }) => {
  const { h } = usePaneSize();
  return (
    <span className="hero-note">
      <span className="hero-note__icon">{icon(NOTE_ICON[h])}</span>
      {text && <span className="hero-note__text">{text}</span>}
    </span>
  );
};

// Is there room for the words, or only for the mark? `heroPx` gives the width of
// the hero at a step. `split` = the pane has a chart column to the right of it (W
// and L).
export function useNoteFits(heroPx: (step: PaneHeight) => number, text: string, split: boolean): boolean {
  return usePaneValue((box) =>
    noteFits(box, heroPx(paneSizeFor(box.w, box.h).h), text, { graphic: false, micro: false, split }),
  );
}
