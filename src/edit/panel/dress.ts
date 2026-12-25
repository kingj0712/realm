// The open tab with one pane in another look. Pure.
import type { House, Thing } from '../../house';
import { CANONICAL_COLS, collides, type GridItem } from '../../layout/grid';
import { resizeAlone } from '../canvas/moves';
import { classOf, sizesFor } from '../canvas/sizes';
import { firstLook, nearestSize, type Carried } from '../looks';
import { SIZE, type LayoutItem } from '../types';

export type Dress = Omit<Carried, 'kept'>;

// A pane nobody has given a size gets the one that look is made for, if there is room: a
// dial in the strip an alarm stood in is a disappointment. One that somebody has sized
// keeps it, and so does one of a size that is none of ours. `before` is the page as it was
// when the pane had that look, when nobody has moved anything since: then going back is
// going back.
//
// Notes to self: nobody beside it ever moves for a look. It was put into the nearest of our
// sizes once, and the neighbors made room. In a dashboard from before the size classes
// nearly every pane has a size of its own, so one press on a picture threw its neighbors
// across the page and everything below went down.
export function withLook(
  items: LayoutItem[],
  item: LayoutItem,
  { type, props, w, h }: Dress,
  before?: readonly GridItem[],
): LayoutItem[] {
  const dressed = items.map((it) => (it.id === item.id ? { ...it, type, props } : it));
  if (before) {
    const was = new Map(before.map(({ id, x, y, w, h }) => [id, { x, y, w, h }]));
    return dressed.map((it) => ({ ...it, ...was.get(it.id) }));
  }
  const sized = (size: { w: number; h: number }) =>
    dressed.map((it) => (it.id === item.id ? { ...it, ...size } : it));
  const isFree = (size: { w: number; h: number }) =>
    item.x + size.w <= CANONICAL_COLS &&
    !items.some((it) => it.id !== item.id && collides(it, { ...item, ...size }));

  const best = SIZE[sizesFor({ type, props })[0]];
  if (classOf(item) === sizesFor(item)[0]) {
    const alone = resizeAlone(dressed, item.id, best);
    if (alone) return alone;
    if (isFree(best)) return sized(best);
  }
  // One of ours that the new look is not good at: the nearest that it is.
  return classOf(item) !== null && isFree({ w, h }) ? sized({ w, h }) : dressed;
}

// For something the look of a pane cannot show: the pane it would be if it had just been
// dropped. An alarm that is pointed at the level of the pit is a number, because an alarm
// about a number says that all is well for ever.
export function dressFor(item: LayoutItem, thing: Thing, house: House): Dress | null {
  const offer = firstLook(thing, house);
  if (!offer) return null;
  const { look, props } = offer;
  return { type: look.type, props: structuredClone(props), ...nearestSize(look, props, item) };
}
