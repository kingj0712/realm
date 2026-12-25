import { lineWidth } from './fit';

// As much of a context line as fits in `room` px: whole pieces, the most important
// first, dropped from the end. A line that ends in dots has lost a fact without
// saying which.
// `more` is for a list of names, where how many are missing is part of the answer:
// "Take out trash, Mow lawn, +2 more".
export function fitLine(
  pieces: readonly string[],
  room: number,
  { more = false }: { more?: boolean } = {},
): string {
  for (let n = pieces.length; n > 0; n -= 1) {
    const left = more ? pieces.length - n : 0;
    const line = pieces.slice(0, n).join(', ') + (left > 0 ? `, +${left} more` : '');
    if (lineWidth(line) <= room) return line;
  }
  return pieces[0] ?? '';
}
