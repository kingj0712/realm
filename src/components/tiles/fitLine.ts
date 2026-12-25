import { lineWidth } from '../pane/fit';

// As much of a context line as fits in `room` px: whole pieces, the most important
// first, dropped from the end. A line that ends in dots has lost a fact without
// saying which.
export function fitLine(pieces: readonly string[], room: number): string {
  let line = pieces[0] ?? '';
  for (const piece of pieces.slice(1)) {
    const longer = `${line}, ${piece}`;
    if (lineWidth(longer) > room) break;
    line = longer;
  }
  return line;
}
