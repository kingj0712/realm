// What the pane specs render, and at which sizes. No imports from src: the
// capture scripts load this file as it is.
export type PaneCase = [id: string, type: string, props: Record<string, unknown>];

export const SIZES: Array<[name: string, w: number, h: number, screen: number, cls: string]> = [
  ['S', 3, 4, 1440, 'S'],
  ['M', 3, 8, 1440, 'M'],
  ['T', 3, 12, 1440, 'T'],
  ['W', 6, 4, 1440, 'W'],
  ['L', 6, 8, 1440, 'L'],
  ['XL', 6, 12, 1440, 'XL'],
  ['band', 12, 4, 1440, 'W'],
  // A pane can be dragged to any number of rows, so the heights between the
  // classes count too. Six rows (160px) is where they used to break.
  ['5 rows', 3, 5, 1440, 'S'],
  ['6 rows', 3, 6, 1440, 'M'],
  ['7 rows', 3, 7, 1440, 'M'],
  ['10 rows', 3, 10, 1440, 'M'],
  ['11 rows', 3, 11, 1440, 'T'],
  ['wide, 6 rows', 6, 6, 1440, 'L'],
  ['wide, 11 rows', 6, 11, 1440, 'XL'],
  // Just wide enough for a trend beside the hero (264px and up).
  ['laptop S', 3, 4, 1160, 'S'],
  // Half a page on a laptop is 560px and on a small one 490: wide, and only just.
  ['laptop W', 6, 4, 1160, 'W'],
  ['laptop L', 6, 8, 1160, 'L'],
  ['laptop XL', 6, 12, 1160, 'XL'],
  ['small laptop W', 6, 4, 1024, 'W'],
  ['small laptop L', 6, 8, 1024, 'L'],
  ['small laptop XL', 6, 12, 1024, 'XL'],
  ['small laptop S', 3, 4, 1024, 'S'],
  ['small laptop M', 3, 8, 1024, 'M'],
  ['phone S', 3, 4, 390, 'S'],
  ['phone 6 rows', 3, 6, 390, 'M'],
  ['phone M', 3, 8, 390, 'M'],
  ['phone T', 3, 12, 390, 'T'],
];

// The same with a finger, where a control is half as high again: a tablet and a phone.
export const TOUCH_SIZES: typeof SIZES = [
  ['tablet S', 3, 4, 1024, 'S'],
  ['tablet M', 3, 8, 1024, 'M'],
  ['tablet W', 6, 4, 1024, 'W'],
  ['tablet L', 6, 8, 1024, 'L'],
  ['tablet XL', 6, 12, 1024, 'XL'],
  ['phone S', 3, 4, 390, 'S'],
  ['phone M', 3, 8, 390, 'M'],
  ['phone T', 3, 12, 390, 'T'],
];
