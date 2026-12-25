import type { PaneBox } from '../../layout/paneSize';

// Where the picture goes in a pane of this shape. The picture is the pane: it is
// never cropped, and never framed in padding.
//   under    below the header, edge to edge, words under it if there is room
//   beside   as tall as the pane, on its left, the words in what is left
//   whole    all of the pane, the header laid over its top
// Notes to self: a 3x8 pane minus its header is 336 x 188, which is 16:9 to the
// pixel. So the usual camera pane never has text on its picture.
export interface CameraFit {
  mode: 'under' | 'beside' | 'whole';
  w: number;
  h: number;
  // Px under the picture, for `under`.
  left: number;
}

const HEAD = 28; // inset and header
// The least a column of words is worth: a short word and its line, or in a higher
// pane a word at full size.
const WORDS_W = 130;
const WORDS_W_TALL = 200;

export function cameraFit(box: PaneBox, aspect: number): CameraFit {
  // The pane's 1px border is not picture.
  const w = Math.floor(box.w) - 2;
  const h = Math.floor(box.h) - 2;
  if (w - h * aspect >= (h > 200 ? WORDS_W_TALL : WORDS_W))
    return { mode: 'beside', w: Math.round(h * aspect), h, left: 0 };
  const below = h - HEAD - Math.round(w / aspect);
  if (below >= -4) {
    // Too little left for a line of text: the picture's well takes it.
    const left = below >= 36 ? below : 0;
    return { mode: 'under', w, h: h - HEAD - left, left };
  }
  return { mode: 'whole', w, h, left: 0 };
}
