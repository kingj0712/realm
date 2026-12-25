// A dashboard of one tab, for tests that are about its panes.

const SIZES = { S: [3, 4], W: [6, 4], M: [3, 8], L: [6, 8], T: [3, 12], XL: [6, 12] } as const;
export type Size = keyof typeof SIZES;

export interface Pane {
  id: string;
  type: string;
  props: Record<string, unknown>;
  size: Size;
}

// pane('door', 'ButtonTile', 'lock.front_door', 'M')
export const pane = (
  id: string,
  type: string,
  props: string | Record<string, unknown>,
  size: Size = 'S',
): Pane => ({ id, type, size, props: typeof props === 'string' ? { entityId: props } : props });

// From left to right, a new row when it is full.
export function board(panes: readonly Pane[]) {
  let [x, y, tallest] = [0, 0, 0];
  const items = panes.map(({ id, type, props, size }) => {
    const [w, h] = SIZES[size];
    if (x + w > 12) [x, y, tallest] = [0, y + tallest, 0];
    const item = { id, type, x, y, w, h, props };
    x += w;
    tallest = Math.max(tallest, h);
    return item;
  });
  return { version: 5, tabs: [{ id: 'house', name: 'House', items, alarmEntities: [] as string[] }] };
}
