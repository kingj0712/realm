import type { FC } from 'react';

interface RowAxisProps {
  // The strips stand between the names and the ages, not under the rows.
  middle?: boolean;
  // Px kept for the word at the end of each row, the same as the rows get.
  wordPx?: number;
  // How far back the strips go.
  span?: string;
  // Px in front of the names: the mark of the rows and its gap.
  markPx?: number;
}

// One time axis for the strips of every row of a list. Goes in ListSlot's `foot`.
export const RowAxis: FC<RowAxisProps> = ({ middle = false, wordPx = 0, markPx = 24, span = '24 h' }) => (
  <div className={`row-axis${middle ? ' row-axis--middle' : ''}`} style={{ marginLeft: markPx }} aria-hidden>
    <span className="row-axis__span">
      <span>{span}</span>
      <span>Now</span>
    </span>
    {middle && wordPx > 0 && <span style={{ width: wordPx }} />}
  </div>
);
