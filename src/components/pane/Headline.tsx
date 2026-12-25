import type { FC } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { heroRoom, lineWidth } from './fit';
import { StatusGlyph, type GlyphKind } from './StatusGlyph';

const GLYPH_PX = 28; // the mark and its gap

// A step under the numerals of its class, in whole steps, like a state word.
const STEPS = { short: [24, 20, 16], regular: [32, 24, 20], tall: [44, 32, 24, 20] } as const;

interface HeadlineProps {
  children: string;
  // A list stands beside it in a wide pane (the pane has a `flex`).
  split: boolean;
  // How serious it was, for a line out of a log.
  glyph?: GlyphKind | null;
}

// A sentence as the big thing on a pane: the next event, the newest message.
// Natural case, because it is somebody's words and not a state. Too long for every
// step, it takes two lines.
export const Headline: FC<HeadlineProps> = ({ children, split, glyph }) => {
  const { h } = usePaneSize();
  // 0 = too long at any step.
  const px = usePaneValue((box) => {
    const room = heroRoom(box, { graphic: false, micro: false, split }) - (glyph ? GLYPH_PX : 0);
    return STEPS[h].find((s) => (lineWidth(children) * 1.04 * s) / 12 <= room) ?? 0;
  });
  const long = px === 0;
  const mark = glyph && (
    <span
      className={`headline__glyph${long ? ' is-long' : ''}`}
      // Its middle on the middle of the capitals, whatever size those are.
      style={long ? undefined : { transform: `translateY(${10 - Math.round(px * 0.35)}px)` }}
    >
      <StatusGlyph kind={glyph} size={20} />
    </span>
  );
  const text = (
    <span
      className={`headline${long ? ' is-long' : ''}${px === 44 ? ' is-tall' : ''}`}
      style={{ fontSize: `calc(${px || (h === 'short' ? 16 : 20)}px * var(--canvas-scale))` }}
      title={children}
    >
      {children}
    </span>
  );
  // Side by side in a box of their own: the mark belongs to the first line, and whether
  // there is a second one only the browser knows.
  return long && mark ? (
    <span className="headline-pair">
      {mark}
      {text}
    </span>
  ) : (
    <>
      {mark}
      {text}
    </>
  );
};
