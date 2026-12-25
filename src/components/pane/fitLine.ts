import { lineWidth } from './fit';

// As much of a context line as fits in `room` px: whole pieces, the most important
// first, dropped from the end. A line that ends in dots has lost a fact without
// saying which.
// `more` is for a list of names, where how many are missing is part of the answer:
// "Take out trash, Mow lawn, +2 more". `of` is how many there are, when that is more than
// the ones with a name here.
export function fitLine(
  pieces: readonly string[],
  room: number,
  { more = false, of = pieces.length }: { more?: boolean; of?: number } = {},
): string {
  for (let n = pieces.length; n > 0; n -= 1) {
    const left = more ? of - n : 0;
    const line = pieces.slice(0, n).join(', ') + (left > 0 ? `, +${left} more` : '');
    if (lineWidth(line) <= room) return line;
  }
  return pieces[0] ?? '';
}
